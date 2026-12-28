#include "engine/engine.hpp"
#include "engine/replay.hpp"
#include "engine/return_input.hpp"

#include <algorithm>
#include <cmath>
#include <iterator>

namespace tt::engine {
namespace {

double axis(double v, double low = -1) noexcept {
    return std::isfinite(v) ? std::clamp(v, low, 1.0) : 0.0;
}

bool finite(Vec3 v) noexcept {
    return std::isfinite(v.x) && std::isfinite(v.y) && std::isfinite(v.z);
}

double dot(Quat a, Quat b) noexcept {
    return a.x*b.x + a.y*b.y + a.z*b.z + a.w*b.w;
}

Vec3 mix(Vec3 a, Vec3 b, double t) noexcept {
    const double u = 1 - t;
    return {u*a.x + t*b.x, u*a.y + t*b.y, u*a.z + t*b.z};
}

} // namespace

// Normalized shortest-arc lerp. q and -q describe the same orientation.
Quat blend_rotation(Quat a, Quat b, double t) noexcept {
    t = axis(t, 0);
    const double u = 1 - t;
    if (dot(a, b) < 0) t = -t;
    const Quat r{u*a.x + t*b.x, u*a.y + t*b.y, u*a.z + t*b.z, u*a.w + t*b.w};
    const double length = std::sqrt(dot(r, r));
    if (!(length > 0) || !std::isfinite(length)) return {};
    return {r.x/length, r.y/length, r.z/length, r.w/length};
}

bool valid_events(const Events& events, std::uint32_t tick) noexcept {
    if (events.count < 0 || events.count > static_cast<int>(std::size(events.items))) return false;
    for (int i = 0; i < events.count; ++i) {
        const auto& e = events.items[i];
        if (e.tick != tick || e.side < 0 || e.side > 1 || !finite(e.position) ||
            !std::isfinite(e.speed) || e.speed < 0 ||
            e.kind < Kind::paddle || e.kind > Kind::match) return false;
    }
    return true;
}

InputCommand sanitize(InputCommand i) noexcept {
    return {axis(i.moveX), axis(i.moveZ), axis(i.aimX), axis(i.aimZ),
            axis(i.power, 0), axis(i.spin), i.swing, i.serve};
}

bool valid(const Snapshot& s) noexcept {
    if (s.phase < Phase::ready || s.phase > Phase::match || s.server < 0 || s.server > 1 ||
        !finite(s.ball.position) || !finite(s.ball.velocity) || !finite(s.ball.spin)) return false;
    for (int i = 0; i < 2; ++i) {
        const auto& p = s.players[i];
        const double norm = dot(p.rotation, p.rotation);
        if (!finite(p.position) || !finite(p.paddle) || !std::isfinite(norm) ||
            std::abs(norm - 1) > 1e-5 || s.score[i] < 0 || s.games[i] < 0) return false;
    }
    return true;
}

Snapshot interpolate(const Snapshot& a, const Snapshot& b, double alpha) noexcept {
    // Do not smear a serve reset, discontinuity, score or phase transition.
    if (b.tick <= a.tick || b.tick - a.tick != 1 || a.phase != b.phase ||
        a.server != b.server || !std::isfinite(alpha) || alpha >= 1) return b;
    for (int i = 0; i < 2; ++i)
        if (a.score[i] != b.score[i] || a.games[i] != b.games[i]) return b;
    const double t = std::max(0.0, alpha);
    Snapshot out = b;
    out.ball.position = mix(a.ball.position, b.ball.position, t);
    out.ball.velocity = mix(a.ball.velocity, b.ball.velocity, t);
    out.ball.spin = mix(a.ball.spin, b.ball.spin, t);
    for (int i = 0; i < 2; ++i) {
        const auto& start = a.players[i];
        const auto& end = b.players[i];
        out.players[i] = {mix(start.position, end.position, t), mix(start.paddle, end.paddle, t),
                          blend_rotation(start.rotation, end.rotation, t)};
    }
    return out;
}

// The v1 C bridge owns one active game per WASM instance. Independent
// native simulations use their own Components or Simulation instance.
static Components bridge_components;
static Replay<> bridge_replay;

bool review(std::uint32_t target, double alpha, Snapshot& state, Events& events) noexcept {
    return bridge_replay.read(target, alpha, state, events);
}

void reset(Snapshot& s, std::uint32_t seed) {
    initialize(s, bridge_components, seed);
    bridge_replay.reset(s, bridge_components);
}

void initialize(Snapshot& s, Components& components, std::uint32_t seed) noexcept {
    components = Components(seed);
    s = Snapshot{};
    s.server = static_cast<int>(seed & 1u);
    s.players[0] = {{0, 0, 1.92}, {0.31, 1, 1.57}, {0, 1, 0, 0}};
    s.players[1] = {{0, 0, -1.92}, {-0.31, 1, -1.57}, {}};
    s.ball.position = s.server == 0 ? Vec3{-0.16, 1.02, 1.54} : Vec3{0.16, 1.02, -1.54};
}

bool advance_tick(Snapshot& state, const InputCommand& input, Events& events,
                  Systems systems) noexcept {
    events.count = 0;
    if (state.tick == UINT32_MAX || !valid(state)) return false;
    auto next = state;
    ++next.tick;
    const auto command = sanitize(input);
    Events emitted{};
    for (auto run : {systems.intent, systems.pose, systems.contact, systems.rules}) {
        if (!run) continue;
        if (!run(next, command, emitted) || next.tick != state.tick + 1 ||
            !valid(next) || !valid_events(emitted, next.tick)) return false;
    }
    state = next;
    events = emitted;
    return true;
}

void step(Snapshot& state, const InputCommand& input, Events& events) {
    if (tick(state, bridge_components, input, events))
        bridge_replay.record(input, state, bridge_components);
}

namespace {
bool valid_input(const InputCommand& input) noexcept {
    const auto clean = sanitize(input);
    return input.moveX == clean.moveX && input.moveZ == clean.moveZ &&
           input.aimX == clean.aimX && input.aimZ == clean.aimZ &&
           input.power == clean.power && input.spin == clean.spin;
}

bool consistent(const Checkpoint& cp, bool custom) noexcept {
    const auto& c = cp.components;
    for (const auto& input : c.command)
        if (!valid_input(input)) return false;
    if (custom) return true;
#ifdef TT_ENGINE_MOVEMENT
    for (const auto& motion : c.motion) {
        if (!finite(motion.velocity) || !finite(motion.acceleration) ||
            !finite(motion.driveRequest) || !std::isfinite(motion.strokeLoad) ||
            !std::isfinite(motion.lift) || !std::isfinite(motion.stanceWidth) ||
            !(motion.stepPhase >= 0 && motion.stepPhase < 1) ||
            motion.gait < biomech::Gait::ready || motion.gait > biomech::Gait::brake ||
            motion.support < biomech::Support::both || motion.support > biomech::Support::flight ||
            motion.plantTicks < 0 || !(motion.balance >= 0 && motion.balance <= 1) ||
            !(motion.rightLoad >= 0 && motion.rightLoad <= 1) ||
            !std::isfinite(motion.compression) || motion.splitTicks < 0 ||
            motion.strokeTicks < 0) return false;
    }
#endif
#ifdef TT_ENGINE_MATCH
    const auto& s = cp.current;
    if (!finite(c.stance)) return false;
    if (c.preparing) {
        const auto target = service_stance(s.server, c.stance, c.service);
        if (s.phase != Phase::ready || !c.service.serve ||
            std::abs(c.stance.x - target.x) > 1e-12 ||
            c.stance.y != target.y || c.stance.z != target.z) return false;
    }
    const auto& score = c.rules.score();
    // The rules return to Ready as soon as the point is awarded.
    // The presentation still holds the point for one second. A let
    // also leaves Ready with a positive timer before the next serve.
    const auto phase = c.rules.phase();
    if ((phase == match::Phase::Complete) != (s.phase == Phase::match) ||
        (phase == match::Phase::BetweenGames) != (s.phase == Phase::game) ||
        (phase == match::Phase::Ready) != (s.phase == Phase::ready || s.phase == Phase::point) ||
        ((s.phase == Phase::point || s.phase == Phase::game) && !c.pauseTicks) ||
        (s.phase == Phase::rally && c.pauseTicks)) return false;
    if (score.points.a != static_cast<unsigned>(s.score[0]) ||
        score.points.b != static_cast<unsigned>(s.score[1]) ||
        score.games.a != static_cast<unsigned>(s.games[0]) ||
        score.games.b != static_cast<unsigned>(s.games[1]) ||
        s.server != static_cast<int>(score.server) ||
        c.rules.live() != (s.phase == Phase::rally) ||
        c.toss.has_value() != (c.rules.phase() == match::Phase::Tossing) ||
        c.pauseTicks < 0 || c.pauseTicks > Hz * 2 || c.releaseTick > s.tick ||
        !finite(c.release) || !finite(c.ready.paddle) || !valid_input(c.service))
        return false;
    for (const auto& stroke : c.stroke) {
        if ((stroke.age && s.phase != Phase::rally) ||
            stroke.age < 0 || stroke.age > swingTicks || !std::isfinite(stroke.rise) || !finite(stroke.target) ||
            !valid_input(stroke.command)) return false;
    }
    if (c.pendingReturn) {
        const auto& shot = *c.pendingReturn;
        // Already waited + remaining recovery + the commit tick must fit
        // the window. Widen the addition for untrusted near-limit saves.
        if (!awaiting_local_return(s, c) || shot.tick <= c.releaseTick || shot.tick > s.tick ||
            std::uint64_t{s.tick} - shot.tick + recovery_ticks(c) >= returnBufferTicks ||
            !valid_input({0, 0, shot.aimX, shot.aimZ, shot.power, shot.spin})) return false;
    }
#endif
    return true;
}
} // namespace

bool Simulation::restore(const Checkpoint& cp) noexcept {
    if (cp.version != StateVersion || cp.features != Features || cp.clock.tick != cp.current.tick ||
        cp.previous.tick != (cp.current.tick ? cp.current.tick - 1 : 0) ||
        !(systems_ == cp.pipeline) || !valid(cp.current) || !valid(cp.previous) ||
        !consistent(cp, custom_) || !clock_.restore(cp.clock)) return false;
    components_ = cp.components;
    previous_ = cp.previous;
    current_ = cp.current;
    return true;
}

} // namespace tt::engine
