// Optional integration fixture. The engine owns every point and match outcome.
#include "engine/engine.hpp"
#include <cstdio>
#include <cstring>

int main(int argc, char** argv) {
    using namespace tt;
    const bool extended = argc == 2 && std::strcmp(argv[1], "--extended") == 0;
    if (argc != 1 && !extended) {
        std::fprintf(stderr, "Usage: series [--extended]\n");
        return 1;
    }
    const unsigned matches = extended ? 32 : 8;
    const char* kinds[] = {"paddle", "table", "net", "floor", "serve", "point", "let", "game", "match"};
    for (int near = 0; near < 3; ++near)
    for (int far = 0; far < 3; ++far)
    for (unsigned seed = 0; seed < matches; ++seed) {
        Snapshot s;
        engine::Components components;
        engine::initialize(s, components, seed);
        components.cpu.reset(seed, ai::Skill(far));
        ai::Opponent partner(seed + 324, ai::Skill(near), 0);
        const auto p = ai::profile(ai::Skill(far));
        std::printf("M %d %d %u %d %.4f %.4f\n", near, far, seed, p.latencyTicks, p.aimError, p.attack);
        Events events;
        while (s.phase != Phase::match && s.tick < 200000) {
            // Same observation as engine::tick supplies to its built-in opponent.
            auto view = s;
            ++view.tick;
            if (!engine::tick(s, components, partner.step(view), events)) {
                const auto& p = s.ball.position;
                const auto& v = s.ball.velocity;
                std::fprintf(stderr, "Rejected tick %u, skills %d/%d seed %u, score %d-%d, "
                             "ball (%.9f, %.9f, %.9f), velocity (%.9f, %.9f, %.9f)\n",
                             view.tick, near, far, seed, s.score[0], s.score[1],
                             p.x, p.y, p.z, v.x, v.y, v.z);
                return 2;
            }
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                std::printf("%u %s %d %.7f %.7f %.7f %.7f\n", e.tick, kinds[int(e.kind)], e.side,
                            e.position.x, e.position.y, e.position.z, e.speed);
            }
        }
        if (s.phase != Phase::match) {
            std::fprintf(stderr, "No result by tick %u, skills %d/%d seed %u, score %d-%d\n",
                         s.tick, near, far, seed, s.score[0], s.score[1]);
            return 3;
        }
    }
}
