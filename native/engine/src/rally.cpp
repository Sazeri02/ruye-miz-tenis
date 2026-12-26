#include "engine/engine.hpp"
#ifdef TT_ENGINE_MATCH
#include <algorithm>
#include <cmath>
#include <iterator>

namespace tt::engine {
namespace {
using match::Action;
using match::Player;


// Match uses stable competitor identities. The v1 packet uses court ends.
bool dispatch(Components& c, Snapshot& s, Events& out, Action action,
              Player actor = Player::None, match::Toss facts = {}) {
    auto result = c.rules.apply({s.tick, action, actor, facts});
    if (!result.accepted()) return false;
    const int first = out.count;
    if (!match::publish(c.rules, result, s, out)) return false;
    if (c.rules.score().nearEnd == Player::B) {
        std::swap(s.score[0], s.score[1]);
        std::swap(s.games[0], s.games[1]);
        s.server = 1 - s.server;
        for (int i = first; i < out.count; ++i) out.items[i].side = 1 - out.items[i].side;
    }
    if (result.rallyEnded()) {
        c.toss.reset();
        c.pauseTicks = result.gameWon ? Hz * 2 : Hz;
    }
    return true;
}

void stance(Snapshot& s) {
    for (int side = 0; side < 2; ++side) {
        auto& p = s.players[side];
        const double sign = side ? -1 : 1;
        p.paddle = {p.position.x + sign*.31, 1, p.position.z - sign*.35};
        p.rotation = side ? Quat{} : Quat{0, 1, 0, 0};
    }
    const auto root = s.players[s.server].position;
    const double sign = s.server ? -1 : 1;
    s.ball = {{root.x - sign*.16, 1.02, sign*std::max(1.54, sign*root.z - .38)}, {}, {}};
}

bool release(Components& c, Snapshot& s, Events& out) {
    c.releaseTick = s.tick;
    c.release = s.ball.position;
    c.ready = s.players[s.server];
    c.service = c.command[s.server];
    s.ball.velocity = {0, 2.2, 0};
    if (!dispatch(c, s, out, Action::TossBall, c.rules.score().server)) return false;
    // Scripted release assumes an open, visible palm and cleared free arm.
    // Rise, descent and court boundaries are measured by the rules tracker.
    c.toss.emplace(c.rules.score(), s.tick, s.ball, match::Release{true, true, true, true});
    out.items[out.count++] = {s.tick, Kind::serve, s.server, s.ball.position, 2.2};
    return true;
}

// Prescribed blade poses only. Ball and paddle solvers own all impulses.
void service_pose(const Components& c, Snapshot& s) {
    const auto age = s.tick - c.releaseTick;
    const double sign = s.server ? -1 : 1;
    const double speed = 3.55 + .55*c.service.power;
    const double t = std::clamp((static_cast<double>(age) - 95)*Dt, -.06, .032);
    const double u = std::min(1., age / 70.0);
    auto& player = s.players[s.server];
    const auto& a = c.ready.paddle;
    player.paddle = {a.x + (c.release.x - a.x)*u,
                     a.y + (1.105 - a.y + t*c.service.spin)*u,
                     a.z + (c.release.z + sign*(.026 - t*speed) - a.z)*u};
    const double pitch = -.14*u;
    const double yaw = .09*c.service.aimX*u;
    const double w = std::sqrt(1 - pitch*pitch - yaw*yaw);
    player.rotation = s.server ? Quat{-pitch, yaw, 0, w} : Quat{0, w, pitch, yaw};
}

bool judge(Components& c, Snapshot& s, Events& out) {
    const int physicalCount = out.count;
    for (int i = 0; i < physicalCount && c.rules.live(); ++i) {
        const auto e = out.items[i];
        if (e.kind == Kind::table) {
            if (!dispatch(c, s, out, Action::TopBounce, match::occupant(c.rules, e.position.z)))
                return false;
        } else if (e.kind == Kind::net) {
            if (!dispatch(c, s, out, Action::Net)) return false;
        } else if (e.kind == Kind::paddle) {
            const auto actor = match::occupant(c.rules, e.side ? -1 : 1);
            match::Toss facts{};
            if (c.toss) {
                if (!c.toss->read(facts)) return false;
                c.toss.reset();
            }
            if (actor != c.rules.nextHitter()) continue;
            const bool strike = c.rules.phase() == match::Phase::Tossing ||
                                c.rules.phase() == match::Phase::Playable;
            if (!dispatch(c, s, out, strike ? Action::Strike : Action::Obstruction,
                          actor, facts)) return false;
        }
    }
    if (!c.rules.live()) return true;
    if (s.ball.position.y <= .02 || std::abs(s.ball.position.z) > 6 ||
        std::abs(s.ball.position.x) > 4) {
        if (out.count >= static_cast<int>(std::size(out.items))) return false;
        if (s.ball.position.y <= .02)
            out.items[out.count++] = {s.tick, Kind::floor, s.ball.position.z < 0 ? 1 : 0,
                                      s.ball.position, std::abs(s.ball.velocity.y)};
        return dispatch(c, s, out, Action::Out);
    }
    return true;
}
} // namespace

bool rally(const Snapshot& start, Snapshot& s, Components& c, Events& out) noexcept {
    if (s.phase == Phase::match) return true;
    if (c.pauseTicks > 0) {
        if (--c.pauseTicks == 0) {
            if (s.phase == Phase::game && !dispatch(c, s, out, Action::NextGame)) return false;
            s.phase = Phase::ready;
            stance(s);
        }
        return true;
    }
    if (s.phase == Phase::ready) {
        stance(s);
        return !c.command[s.server].serve || release(c, s, out);
    }
    if (s.phase != Phase::rally) return true;
    // A detached rally snapshot is also a supported solver fixture.
    if (!c.rules.live()) return contacts(start, s, out);
    if (s.tick - c.releaseTick <= 103) service_pose(c, s);
    if (!contacts(start, s, out)) return false;
    if (c.toss && !c.toss->sample(s.tick, s.ball, true, true)) return false;
    return judge(c, s, out);
}

} // namespace tt::engine
#endif
