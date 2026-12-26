// Offline receiving-stroke experiment. This requires an integrated engine checkout.
#include "engine/engine.hpp"
#include "ball/ball.hpp"
#include <vector>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>

using namespace tt;

namespace {
struct World {
    Snapshot state{};
    engine::Components components;
};

struct Trial {
    int id{};
    unsigned seed{}, tick{}, release{29};
    InputCommand serve{};
    Vec3 point{};
    BallState exit{};
};

std::istream& operator>>(std::istream& in, Vec3& v) {
    return in >> v.x >> v.y >> v.z;
}

// Inputs from service.mjs --contact. No extrapolation through ambiguous ticks.
Trial read(const std::string& line, int last) {
    std::istringstream in(line);
    Trial t;
    t.serve.serve = true;
    std::string extra;
    if (!(in >> t.id >> t.seed >> t.serve.aimX >> t.serve.aimZ >> t.serve.power
             >> t.serve.spin >> t.tick >> t.point >> t.exit.position
             >> t.exit.velocity >> t.exit.spin)) throw std::runtime_error("Missing fields");
    in >> std::ws;
    if (!in.eof() && (!(in >> t.release) || in >> extra))
        throw std::runtime_error("Invalid release field");
    if (t.id <= last || t.release < 1 ||
        t.tick <= t.release || t.tick > 1200 || t.seed % 2 ||
        std::abs(t.serve.aimX) > 1 || std::abs(t.serve.aimZ) > 1 ||
        std::abs(t.serve.spin) > 1 || t.serve.power < 0 || t.serve.power > 1)
        throw std::runtime_error("Invalid trial");
    return t;
}

bool near(Vec3 a, Vec3 b) {
    return std::hypot(a.x-b.x, a.y-b.y, a.z-b.z) <= 1e-8;
}

Events step(World& w, InputCommand command = {}) {
    Events events{};
    if (!engine::tick(w.state, w.components, command, events))
        throw std::runtime_error("Native tick rejected");
    return events;
}

// A deep serve may bounce on the same tick as the receiver's decision.
// A single far-side table impulse still lets the two control paths agree.
bool supported(const Events& events) {
    return !events.count || (events.count == 1 && events.items[0].kind == Kind::table &&
                             events.items[0].side == 1);
}

// Pause just before the opponent's first commitment. Preserve its decision
// state as well as footwork, time of commitment and aim.
World prepare(const Trial& t) {
    World w;
    engine::initialize(w.state, w.components, t.seed);
    while (w.state.tick < t.tick) {
        auto probe = w;
        const auto emitted = step(probe, w.state.tick + 1 == t.release ? t.serve : InputCommand{});
        if (probe.components.command[1].swing) {
            if (!supported(emitted) || probe.state.phase != Phase::rally ||
                probe.state.tick <= probe.components.releaseTick + 103 ||
                w.components.stroke[1].age || w.components.toss)
                throw std::runtime_error("Unsupported swing boundary");
            return w;
        }
        w = probe;
    }
    throw std::runtime_error("No receiving swing before hit");
}

// Reproduce the commitment tick using public native adapters, so a
// changed command can reach both biomechanics and the blade on that tick.
void commit(World& w, double power = -1, double spin = -2,
            const InputCommand* replacement = nullptr) {
    auto& c = w.components;
    const auto before = w.state;
    auto& s = w.state;
    Events events{};
    if (!engine::advance_tick(s, {}, events)) throw std::runtime_error("Invalid clock");
    c.command[0] = {};
    c.command[1] = engine::sanitize(c.cpu.step(s));
    auto& cmd = c.command[1];
    if (replacement) {
        if (cmd.swing == replacement->swing)
            throw std::runtime_error("Unexpected commitment time");
        const auto moveX = cmd.moveX, moveZ = cmd.moveZ;
        cmd = *replacement;
        cmd.moveX = moveX;
        cmd.moveZ = moveZ;
    } else if (!cmd.swing) throw std::runtime_error("Missing decision");
    if (power >= 0) c.command[1].power = power;
    if (spin >= -1) c.command[1].spin = spin;
    for (int i = 0; i < 2; ++i) {
        auto& p = s.players[i];
        const auto origin = p.position;
        biomech::step(c.motion[i], p, i, c.command[i], c.split[i]);
        c.split[i] = false;
        p.paddle.x += p.position.x - origin.x;
        p.paddle.z += p.position.z - origin.z;
    }
    if (!engine::rally(before, s, c, events) || !engine::valid(s) ||
        !supported(events))
        throw std::runtime_error("Rejected commitment");
}

struct Outcome {
    unsigned tick{};
    Vec3 point{};
    BallState exit{};
    StudioEvent first{};
};

Outcome observe(World w) {
    Outcome result;
    while (w.state.tick < 1200) {
        const auto events = step(w);
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            if (!result.tick) {
                if (e.kind == Kind::table && e.side == 1) {
                    // The second bounce on the receiver's half ends play.
                    if (i + 1 < events.count && events.items[i+1].kind == Kind::point &&
                        events.items[i+1].side == 0) {
                        result.first = e;
                        return result;
                    }
                    continue;
                }
                if (e.kind != Kind::paddle || e.side != 1 || events.count != 1)
                    throw std::runtime_error("Expected a single receiver contact");
                result.tick = e.tick;
                result.point = e.position;
                result.exit = w.state.ball;
            } else {
                result.first = e;
                return result;
            }
        }
    }
    throw std::runtime_error("No first event");
}

bool matches(const Trial& t, const Outcome& a) {
    return a.tick == t.tick && near(a.point, t.point) &&
        near(a.exit.position, t.exit.position) && near(a.exit.velocity, t.exit.velocity)
        && near(a.exit.spin, t.exit.spin);
}

const char* name(const StudioEvent& e) {
    switch (e.kind) {
        case Kind::table: return e.side ? "own" : "landed";
        case Kind::net: return "net";
        case Kind::floor: return "floor";
        case Kind::paddle: return "blade";
        default: throw std::runtime_error("Unsupported first event");
    }
}

void report(const Trial& t, const World& w, const Outcome& a, const char* mode, double tilt = 0) {
    const auto& shot = w.components.command[1];
    const auto& v = a.exit.velocity;
    const auto& p = a.first.position;
    if (!a.tick) {
        std::cout << t.id << ',' << w.state.tick << ',' << shot.power << ',' << shot.spin
                  << ",,double_bounce," << a.first.tick << ',' << mode
                  << ',' << p.x << ',' << p.z << ",,,," << tilt << '\n';
        return;
    }
    const double horizontal = std::hypot(v.x, v.z);
    if (horizontal <= 1e-8) throw std::runtime_error("Undefined travel axis");
    const double top = (a.exit.spin.x * v.z - a.exit.spin.z * v.x)/horizontal;
    std::cout << t.id << ',' << w.state.tick << ',' << shot.power << ',' << shot.spin
              << ',' << a.tick << ',' << name(a.first) << ',' << a.first.tick
              << ',' << mode << ',' << p.x << ',' << p.z << ','
              << std::atan2(v.y, horizontal) * 180 / std::acos(-1.) << ','
              << std::hypot(horizontal, v.y) << ',' << top << ',' << tilt << '\n';
}

// Borrow the recorded choice for a timing sensitivity test only. It may
// depend on future observations, so cannot be used as a live AI policy.
void earlier(const Trial& t, const World& original, bool grid) {
    const auto tick = original.state.tick;
    const auto shot = original.components.command[1];
    World start;
    engine::initialize(start.state, start.components, t.seed);
    if (tick <= t.release + 103 + 12) throw std::runtime_error("Shift reaches service");
    while (start.state.tick < tick - 13)
        step(start, start.state.tick + 1 == t.release ? t.serve : InputCommand{});
    const InputCommand cancel{};
    const auto replay = [&](double power, double spin) {
        auto variant = start;
        commit(variant, power, spin, &shot);
        auto w = variant;
        while (w.state.tick + 1 < tick) {
            const auto events = step(w);
            if (!supported(events)) throw std::runtime_error("Intervening event");
        }
        // Cancel the physical swing at its old time. The virtual opponent
        // keeps its original decision clock and its movement instructions.
        commit(w, -1, -2, &cancel);
        report(t, variant, observe(w), grid ? "early_grid" : "earlier");
    };
    while (start.state.tick + 1 < tick) {
        const auto shift = tick - 1 - start.state.tick;
        if (!grid) replay(-1, -2);
        else if (shift == 6 || shift == 12) {
            for (int i = 0; i <= 10; ++i)
                for (int j = -10; j <= 10; ++j) replay(i / 10., j / 10.);
        }
        step(start);
    }
}

// Left multiply by a world rotation about -X. Positive degrees rotate
// the far player's +Z-facing normal upward, holding the blade centre fixed.
Snapshot tilted(Snapshot s, double degrees) {
    const double a = -degrees * std::acos(-1.) / 360;
    const double x = std::sin(a), w = std::cos(a);
    const auto q = s.players[1].rotation;
    s.players[1].rotation = {w*q.x + x*q.w, w*q.y - x*q.z,
                             w*q.z + x*q.y, w*q.w - x*q.x};
    return s;
}

Outcome replayTilt(const std::vector<Snapshot>& path, double degrees) {
    Outcome result;
    auto prev = tilted(path.front(), degrees);
    for (std::size_t i = 1; i < path.size(); ++i) {
        auto next = tilted(path[i], degrees);
        next.ball = prev.ball;
        Events events{};
        if (!engine::contacts(prev, next, events)) throw std::runtime_error("Contact budget");
        for (int j = 0; j < events.count; ++j) {
            const auto& e = events.items[j];
            if (e.kind == Kind::table && e.side == 1 && !result.tick) continue;
            if (events.count != 1 || result.tick || e.kind != Kind::paddle || e.side != 1)
                throw std::runtime_error("Ambiguous tilted contact");
            result.tick = e.tick;
            result.point = e.position;
            result.exit = next.ball;
        }
        prev = next;
    }
    if (!result.tick) throw std::runtime_error("Tilt missed receiving contact");
    // Past the blade window this measures surface placement in isolation.
    for (int i = 0; i < Hz*2; ++i) {
        Events events{};
        const auto last = prev.ball.position;
        ++prev.tick;
        if (!ball::step(prev, events)) throw std::runtime_error("Ball budget");
        if (events.count) {
            result.first = events.items[0];
            return result;
        }
        if (prev.ball.position.y <= ball::radius) {
            const auto end = prev.ball.position;
            const double f = (last.y - ball::radius) / (last.y - end.y);
            const Vec3 p{last.x + f*(end.x - last.x), ball::radius,
                         last.z + f*(end.z - last.z)};
            result.first = {prev.tick, Kind::floor, p.z < 0 ? 1 : 0, p};
            return result;
        }
    }
    throw std::runtime_error("No terminal surface");
}

void pitch(const Trial& t, World w, const Outcome& control) {
    std::vector<Snapshot> path{w.state};
    step(w);
    const auto decision = w;
    while (w.state.tick <= t.tick + 3) {
        path.push_back(w.state);
        step(w);
    }
    const auto zero = replayTilt(path, 0);
    if (!matches(t, zero) || zero.first.kind != control.first.kind ||
        zero.first.side != control.first.side || zero.first.tick != control.first.tick ||
        !near(zero.first.position, control.first.position))
        throw std::runtime_error("Surface and live control differ");
    for (int i = -30; i <= 30; ++i) {
        const double degrees = i * .5;
        report(t, decision, replayTilt(path, degrees), "pitch", degrees);
    }
}

void run(const Trial& t, const std::string& mode) {
    const auto checkpoint = prepare(t);
    auto branch = checkpoint;
    auto original = branch;
    step(original);
    const auto baseline = observe(original);
    commit(branch);
    const auto check = observe(branch);
    if (!matches(t, baseline) || !matches(t, check) ||
        check.first.tick != baseline.first.tick || check.first.kind != baseline.first.kind ||
        check.first.side != baseline.first.side || !near(check.first.position, baseline.first.position))
        throw std::runtime_error("Control difference");
    report(t, branch, check, "control");
    if (mode == "--pitch") return pitch(t, checkpoint, baseline);
    if (mode == "--earlier" || mode == "--early-grid")
        return earlier(t, branch, mode == "--early-grid");
    if (mode == "--grid" || mode == "--push") {
        const bool fine = mode == "--push";
        const double scale = fine ? 40 : 10;
        for (int i = fine ? 2 : 0; i <= (fine ? 18 : 10); ++i) {
            for (int j = fine ? -16 : -10; j <= (fine ? 0 : 10); ++j) {
                auto w = checkpoint;
                commit(w, i / scale, j / scale);
                report(t, w, observe(w), fine ? "push" : "grid");
            }
        }
        return;
    }
    if (mode != "--axes") return;
    for (int i = 0; i <= 10; ++i) {
        auto w = checkpoint;
        commit(w, i / 10.);
        report(t, w, observe(w), "power");
    }
    for (int i = -10; i <= 10; ++i) {
        auto w = checkpoint;
        commit(w, -1, i / 10.);
        report(t, w, observe(w), "spin");
    }
}
} // namespace

int main(int argc, char** argv) {
    const std::string mode = argc == 2 ? argv[1] : "";
    if (argc > 1 && mode != "--axes" && mode != "--grid" && mode != "--earlier" &&
        mode != "--early-grid" && mode != "--pitch" && mode != "--push") return 2;
    static_assert(engine::Features == 31, "Requires all gameplay adapters");
    std::cout << std::setprecision(12) << "id,decision,power,spin,hit,first,event_tick,mode,x,z,elevation_deg,speed,top,tilt_deg\n";
    std::string line;
    int last = -1;
    try {
        while (std::getline(std::cin, line)) {
            const auto t = read(line, last);
            last = t.id;
            run(t, mode);
        }
    } catch (const std::exception& e) {
        std::cerr << "At or after " << last << ": " << e.what() << '\n';
        return 2;
    }
    return !std::cin.eof() || last < 0;
}
