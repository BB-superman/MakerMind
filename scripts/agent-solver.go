// Build in the pinned easyeda-agent module. Stdin/stdout only, no editor session.
package main

import (
	"context"
	"encoding/json"
	"os"
	"time"

	"github.com/zhoushoujianwork/easyeda-agent/pkg/pcbmodel"
	"github.com/zhoushoujianwork/easyeda-agent/pkg/pcbrouting"
	"github.com/zhoushoujianwork/easyeda-agent/pkg/pcbsolve"
	"github.com/zhoushoujianwork/easyeda-agent/pkg/pcbsolve/evalcheck"
)

type input struct {
	Board   pcbmodel.Board
	Request pcbsolve.Request
	Verify  *[]pcbrouting.JointCandidate
}

func solve(in input) (any, error) {
	if in.Verify != nil {
		return evalcheck.Verify(in.Board, in.Request, *in.Verify)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	result, err := pcbsolve.Solve(ctx, in.Board, in.Request)
	if err != nil || len(result.Candidates) == 0 {
		return result, err
	}
	candidate := result.Candidates[0]
	check, err := evalcheck.Verify(candidate.Board, in.Request, candidate.Routes)
	return map[string]any{"status": result.Status, "states": result.States,
		"routes": candidate.Routes, "moves": candidate.Moves, "check": check}, err
}

func main() {
	var in input
	if err := json.NewDecoder(os.Stdin).Decode(&in); err != nil {
		panic(err)
	}
	out, err := solve(in)
	if err != nil {
		out = map[string]string{"status": "error", "reason": err.Error()}
	}
	if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
		panic(err)
	}
}
