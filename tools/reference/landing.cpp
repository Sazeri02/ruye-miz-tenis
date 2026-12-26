// Replay from a completed receiving-paddle tick with no subsequent paddle.
// Compare only the first surface event, before any unmodelled intervention.
#include "ball/solver.hpp"
#include <cmath>
#include <iostream>
#include <iomanip>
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

// Hold the measured speed, horizontal direction and spin vector fixed.
// This is a launch sensitivity test, not a prescription for paddle pitch.
void sweep(State s) {
    constexpr double radians = 3.141592653589793 / 180;
    const auto v = s.velocity;
    const auto horizontal = std::hypot(v.x, v.z);
    if (horizontal <= 1e-8) throw std::runtime_error("Undefined azimuth");
    const auto speed = tt::ball::norm(v);
    const auto initial = std::atan2(v.y, horizontal);
    int eligible = 0, best = 0;
    for (int i = -60; i <= 60; ++i) {
        const auto angle = initial + i * .25 * radians;
        if (std::abs(angle) >= 90 * radians) continue;
        const auto factor = speed * std::cos(angle) / horizontal;
        s.velocity = {v.x * factor, speed * std::sin(angle), v.z * factor};
        const auto result = simulate(s);
        if (result.kind != "landed") continue;
        const auto& p = result.position;
        if (std::abs(p.x) > tt::ball::halfWidth - .05 ||
            p.z > tt::ball::halfLength - .05 || p.z < .05) continue;
        if (!eligible || std::abs(i) < std::abs(best)) best = i;
        ++eligible;
    }
    std::cout << ' ' << eligible << ' ';
    if (eligible) std::cout << best * .25;
    else std::cout << "none";
}

// Replay a confirmed floor-first miss. Require both horizontal endpoints
// supplied by WASM to agree before resolving the descent within the tick.
void plane(State s, int ticks, std::istream& input) {
    using namespace tt::ball;
    int bracket;
    double x0, z0, x1, z1;
    std::string extra;
    if (!(input >> bracket >> x0 >> z0 >> x1 >> z1) || input >> extra ||
        bracket <= 0 || bracket > ticks) throw std::runtime_error("Invalid bracket");
    for (int i = 1; i < bracket; ++i) {
        const auto result = advance(s);
        if (result.exhausted || result.count) throw std::runtime_error("Not free flight");
    }
    const auto p = s.position;
    const auto q = flight(s, tt::Dt).position;
    constexpr double height = tableY + radius;
    if (std::hypot(p.x-x0,p.z-z0) > 1e-8 || std::hypot(q.x-x1,q.z-z1) > 1e-8 ||
        p.y < height || q.y >= height) throw std::runtime_error("Bracket mismatch");
    double lo = 0, hi = tt::Dt;
    for (int i = 0; i < 32; ++i) {
        const double mid = (lo + hi) * .5;
        if (flight(s, mid).position.y >= height) lo = mid;
        else hi = mid;
    }
    const auto r = flight(s, hi).position;
    std::cout << std::setprecision(12) << ' ' << r.x << ' ' << r.z << ' ' << hi * 1000;
}

int main(int argc, char** argv) {
    const bool vary = argc == 2 && std::string(argv[1]) == "--sweep";
    const bool crossing = argc == 2 && std::string(argv[1]) == "--plane";
    if (argc != 1 && !vary && !crossing) return 2;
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
            (!crossing && input >> extra) || id <= last || ticks <= 0 ||
            (crossing && expected != "floor")) return 2;
        last = id;
        const auto result = simulate(s);
        if (expected != result.kind || ticks != result.ticks) {
            std::cerr << "Trial " << id << " expected " << expected << " at +" << ticks
                      << ", got " << result.kind << " at +" << result.ticks << '\n';
            return 3;
        }
        ++count;
        std::cout << id << ' ' << result.kind << ' ' << result.ticks;
        if (vary) sweep(s);
        if (crossing) {
            try { plane(s, ticks, input); }
            catch (const std::exception& e) {
                std::cerr << "Trial " << id << " " << e.what() << '\n';
                return 4;
            }
        }
        std::cout << '\n';
    }
    return !std::cin.eof() || !count;
}
