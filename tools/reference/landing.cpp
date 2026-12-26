// Replay from a completed receiving-paddle tick with no subsequent paddle.
// Compare only the first surface event, before any unmodelled intervention.
#include "ball/solver.hpp"
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>

using tt::ball::State;

struct Result {
    std::string kind;
    int ticks;
    tt::Vec3 position;
};

Result simulate(State s) {
    using namespace tt::ball;
    for (int i = 1; i <= 2 * tt::Hz; ++i) {
        const auto result = advance(s);
        if (result.exhausted) throw std::runtime_error("Contact budget exceeded");
        if (result.count) {
            const auto& hit = result.contacts[0];
            const auto kind = hit.kind != Impact::Table ? "net" :
                (hit.centre.z < 0 ? "own" : "landed");
            return {kind, i, hit.centre};
        }
        if (s.position.y <= radius) return {"floor", i, s.position};
    }
    throw std::runtime_error("No terminal event within two seconds");
}

int main() {
    int count = 0, last = -1;
    std::string line;
    while (std::getline(std::cin, line)) {
        std::istringstream input(line);
        int id, ticks;
        std::string expected, extra;
        State s{};
        auto& p = s.position;
        auto& v = s.velocity;
        auto& w = s.spin;
        if (!(input >> id >> expected >> ticks >> p.x >> p.y >> p.z >>
              v.x >> v.y >> v.z >> w.x >> w.y >> w.z) ||
            input >> extra || id <= last || ticks <= 0) return 2;
        last = id;
        const auto result = simulate(s);
        if (expected != result.kind || ticks != result.ticks) {
            std::cerr << "Trial " << id << " expected " << expected << " at +" << ticks
                      << ", got " << result.kind << " at +" << result.ticks << '\n';
            return 3;
        }
        ++count;
        std::cout << id << ' ' << result.kind << ' ' << result.ticks << '\n';
    }
    return !std::cin.eof() || !count;
}
