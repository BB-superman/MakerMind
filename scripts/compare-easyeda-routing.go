// Run with the pinned upstream Go module as working directory. No editor or network I/O.
package main

import (
	"context"
	"encoding/json"
	"github.com/zhoushoujianwork/easyeda-agent/pkg/pcbmodel"
	"github.com/zhoushoujianwork/easyeda-agent/pkg/pcbrouting"
	"github.com/zhoushoujianwork/easyeda-agent/pkg/pcbsolve"
	"github.com/zhoushoujianwork/easyeda-agent/pkg/pcbsolve/evalcheck"
	"math"
	"os"
)

type sample struct {
	Automatic         []pcbrouting.JointCandidate
	AutomaticExpanded int
	ID                string
	Board             pcbmodel.Board
	Request           pcbsolve.Request
	Local             []pcbrouting.JointCandidate
	Adapted           []pcbrouting.JointCandidate
	AdaptedExpanded   int
	Expanded          int
}

func (s sample) check(paths []pcbrouting.JointCandidate) map[string]any {
	r, err := evalcheck.Verify(s.Board, s.Request, paths)
	if err != nil {
		panic(err)
	}
	out := map[string]any{"status": r.Status}
	if r.Status != "pass" {
		out["reason"] = r.Reason
		// Additional measurement only. Never override the common verdict.
		if len(paths) == len(s.Request.Routing.Demands) {
			minGap := math.Inf(1)
			for _, c := range paths {
				for _, route := range c.Routes {
					for i, p := range route.Points[1:] {
						a := route.Points[i]
						x, y := p[0]-a[0], p[1]-a[1]
						for _, comp := range s.Board.Components {
							for _, pad := range comp.Pads {
								if pad.Net == route.Net || pad.Shape != "circle" || pad.Layer != route.Layer {
									continue
								}
								u, v := pad.Center[0]-a[0], pad.Center[1]-a[1]
								t := math.Max(0, math.Min(1, (x*u+y*v)/(x*x+y*y)))
								minGap = math.Min(minGap, math.Hypot(u-t*x, v-t*y)-(pad.Width+route.Width)/2)
							}
						}
					}
				}
			}
			if !math.IsInf(minGap, 1) {
				out["circleGapMil"] = math.Round(minGap*1000) / 1000
			}
		}
		return out
	}
	for _, c := range paths {
		first, last := c.Routes[0].Points, c.Routes[len(c.Routes)-1].Points
		a, b := first[0], last[len(last)-1]
		for _, route := range c.Routes {
			for _, p := range route.Points {
				diff := func(k int) float64 {
					return math.Max(0, math.Max(math.Min(a[k], b[k])-p[k], p[k]-math.Max(a[k], b[k])))
				}
				if math.Hypot(diff(0), diff(1)) > s.Request.Routing.MaxDetour+1e-6 {
					return map[string]any{"status": "fail", "reason": "outside detour limit"}
				}
			}
		}
	}
	out["mil"] = math.Round(r.RouteLength*1000) / 1000
	out["bends"] = r.Bends
	out["vias"] = r.NewVias
	return out
}
func main() {
	var cases []sample
	if err := json.NewDecoder(os.Stdin).Decode(&cases); err != nil {
		panic(err)
	}
	rows := []any{}
	for _, s := range cases {
		r, err := pcbsolve.Solve(context.Background(), s.Board, s.Request)
		if err != nil {
			panic(err)
		}
		up := map[string]any{"status": r.Status, "reason": r.Reason}
		if len(r.Candidates) > 0 {
			up = s.check(r.Candidates[0].Routes)
		}
		rows = append(rows, map[string]any{
			"case": s.ID, "budget": s.Request.MaxStates, "routeBudget": s.Request.Routing.MaxStates,
			"upstream": up, "upstreamStates": r.States,
			"makerMind": s.check(s.Local), "makerMindExpanded": s.Expanded,
			"improved": s.check(s.Adapted), "adaptedExpanded": s.AdaptedExpanded,
			"automatic": s.check(s.Automatic), "automaticExpanded": s.AutomaticExpanded,
		})
	}
	if err := json.NewEncoder(os.Stdout).Encode(rows); err != nil {
		panic(err)
	}
}
