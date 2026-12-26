#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include <cstdio>
#include <string>

// Binary pipe to a process on this host. Include the observed packet
// explicitly, never serialize C++ object storage or bool padding.
template<std::size_t N>
bool write(const double (&data)[N]) {
    return std::fwrite(data, sizeof(double), N, stdout) == N;
}

int main(int argc, char** argv) {
    using namespace tt;
    const bool scan = argc == 4 && std::string(argv[3]) == "--scan";
    if (argc != 3 && !scan) return 2;
    const unsigned seed = std::stoul(argv[1]);
    const int skill = std::stoi(argv[2]);
    if (skill < 0 || skill > 2) return 2;
    Snapshot s{};
    engine::Components world;
    engine::initialize(s, world, seed);
    ai::Opponent pilot(seed * 881, ai::Skill(skill), 0);
    while (s.phase != Phase::match && s.tick < 200000) {
        const auto c = pilot.step(s);
        Events events{};
        const bool accepted = engine::tick(s, world, c, events);
        if (scan) {
            if (!accepted) return 1;
            continue;
        }
        const auto& b = s.ball;
        const double row[]{
            c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, double(c.swing), double(c.serve),
            double(s.tick), double(s.phase), double(s.server), double(s.score[0]), double(s.score[1]),
            double(s.games[0]), double(s.games[1]), b.position.x, b.position.y, b.position.z,
            b.velocity.x, b.velocity.y, b.velocity.z, b.spin.x, b.spin.y, b.spin.z
        };
        if (!write(row)) return 2;
        for (const auto& player : s.players) {
            const auto& p = player.position;
            const auto& g = player.paddle;
            const auto& q = player.rotation;
            const double pose[]{p.x, p.y, p.z, g.x, g.y, g.z, q.x, q.y, q.z, q.w};
            if (!write(pose)) return 2;
        }
        const double count[]{double(events.count)};
        if (!write(count)) return 2;
        if (!accepted) {
            std::fprintf(stderr, "seed %u skill %d rejected tick %u\n", seed, skill, s.tick + 1);
            return 1;
        }
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            const double event[]{double(e.tick), double(e.kind), double(e.side), e.position.x,
                                 e.position.y, e.position.z, e.speed};
            if (!write(event)) return 2;
        }
    }
    if (scan) std::printf("%u\n", s.tick);
    return s.phase == Phase::match ? 0 : 1;
}
