// Offline integration probe. Emit anonymous event measurements from a complete
// match through the native engine, with public InputCommand as the only control.
#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include <algorithm>
#include <charconv>
#include <cstring>
#include <cstdio>

using namespace tt;

bool parse(const char* arg, unsigned& value) {
    const char* end = arg + std::strlen(arg);
    const auto result = std::from_chars(arg, end, value);
    return result.ec == std::errc{} && result.ptr == end;
}

struct Extent {
    double lo{}, hi{};
    void add(double x) {
        lo = std::min(lo, x);
        hi = std::max(hi, x);
    }
};

int main(int argc, char** argv) {
    static_assert(engine::Features == 31, "Requires movement, AI, ball, paddle and match");
    unsigned seed{}, level{};
    if (argc != 3 || !parse(argv[1], seed) || !parse(argv[2], level) || level > 2) {
        std::fputs("Usage: match SEED LEVEL (0, 1 or 2)\n", stderr);
        return 1;
    }
    Snapshot s{};
    engine::Components world;
    engine::initialize(s, world, seed);
    ai::Opponent pilot(seed * 881, ai::Skill(level), 0);
    std::puts("seed,level,serve_tick,hit_tick,side,speed_m_s,x0,z0,x1,z1,x0_min,x0_max,z0_min,z0_max,x1_min,x1_max,z1_min,z1_max");
    unsigned serve = 0;
    Extent spans[4]{};
    auto reset = [&] {
        for (int i = 0; i < 2; ++i) {
            const auto& p = s.players[i].position;
            spans[2*i] = {p.x,p.x};
            spans[2*i+1] = {p.z,p.z};
        }
    };
    reset();
    while (s.phase != Phase::match && s.tick < 200000) {
        const auto input = pilot.step(s);
        Events events{};
        if (!engine::tick(s, world, input, events)) return 2;
        for (int i = 0; i < 2; ++i) {
            spans[2*i].add(s.players[i].position.x);
            spans[2*i+1].add(s.players[i].position.z);
        }
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            if (e.kind == Kind::serve) { serve = s.tick; reset(); }
            if (e.kind != Kind::paddle) continue;
            const auto& a = s.players[0].position;
            const auto& b = s.players[1].position;
            std::printf("%u,%u,%u,%u,%d,%.8g,%.8g,%.8g,%.8g,%.8g",
                        seed, level, serve, s.tick, e.side, e.speed, a.x, a.z, b.x, b.z);
            for (auto span : spans) std::printf(",%.8g,%.8g", span.lo, span.hi);
            std::putchar('\n');
            reset();
        }
    }
    return s.phase == Phase::match ? 0 : 3;
}
