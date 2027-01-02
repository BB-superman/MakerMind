// Compile against the project's firmware headers. Events are emitted by its USB player.
#include "config.h"
#include "display.h"
#include <cassert>

int main() {
    Config cfg;
    defaults(cfg);
    assert(valid(cfg));
    Press press;
    for (int m = 0; m < 3; ++m) {
        auto &profile = cfg.p[m];
        Frame frame{};
        frame.m = m;
        frame.link = 1;
        frame.level = 4;
        for (int i = 0; i < 6; ++i)
            strcpy(frame.names[i], profile.a[i].label);
        uint8_t bitmap[1024];
        render(frame, bitmap);
        char filename[32];
        sprintf(filename, "oled%d.raw", m);
        auto file = fopen(filename, "wb");
        assert(file && fwrite(bitmap, 1, sizeof(bitmap), file) == sizeof(bitmap));
        fclose(file);
        for (int key = 0; key < 12; ++key) {
            Player player;
            player.link = 1;
            assert(player.push(key));
            int reports = 0;
            auto send = [&](int, Step s) {
                if (s.code) {
                    printf("%d %d %s %u %u %u\n", m, key, profile.a[key].label, s.type, s.mod, s.code);
                    ++reports;
                }
                return true;
            };
            for (unsigned t = 0; player.n && t < 1000; ++t)
                player.tick(profile, t, send);
            assert(reports == 1 && !player.n);
        }
        assert(press.tick(1, 0) == 0 && press.tick(0, 799) == 0);
        assert(press.tick(0, 800) == 2 && press.tick(-1, 850) == 0);
    }
}
