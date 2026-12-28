#include "match/studio.hpp"
#include <iterator>
#include <cmath>
#include <algorithm>

namespace tt::match {

std::optional<Placement> placementAt(Vec3 centre) noexcept {
    if (!std::isfinite(centre.x) || !std::isfinite(centre.y) || !std::isfinite(centre.z) ||
        centre.y <= 0.76)
        return std::nullopt;
    // The closest point on the top must be within one ball radius.
    // Independent axis limits admit impossible hits outside a corner.
    constexpr double reach = 0.02 + 1e-6; // includes solver separation
    const auto dx = std::max(0., std::abs(centre.x) - .7625);
    const auto dy = centre.y - .76;
    const auto dz = std::max(0., std::abs(centre.z) - 1.37);
    if (dx*dx + dy*dy + dz*dz > reach*reach) return std::nullopt;
    const double right = centre.z >= 0 ? -centre.x : centre.x;
    return Placement{
        static_cast<std::int16_t>(std::round(std::clamp(right, -0.7625, 0.7625) * 1000)),
        static_cast<std::int16_t>(std::round(std::min(std::abs(centre.z), 1.37) * 1000))
    };
}

bool publish(const Match& rules, const Decision& result, Snapshot& state, Events& events) {
    if (!result.accepted()) return false;
    if (result.call == Call::Clock) return true;
    const auto& score = rules.score();
    state.score[0] = static_cast<int>(score.points.a);
    state.score[1] = static_cast<int>(score.points.b);
    state.games[0] = static_cast<int>(score.games.a);
    state.games[1] = static_cast<int>(score.games.b);
    state.server = static_cast<int>(score.server);
    state.phase = rules.live() ? tt::Phase::rally : tt::Phase::ready;
    // The engine holds every singles decision during recovery. Advertising
    // ready here can consume the CPU's only serve command during that hold.
    // Kind::let remains the only award event for an unscored replay.
    if (result.rallyEnded() && rules.config().mode == Mode::Singles)
        state.phase = tt::Phase::point;
    if (result.gameWon) state.phase = tt::Phase::game;
    if (result.matchWon) state.phase = tt::Phase::match;

    if (!result.rallyEnded() || result.call == Call::Drill || result.call == Call::RetryFeed)
        return true;
    const int needed = 1 + result.gameWon + result.matchWon;
    if (events.count < 0 || events.count > static_cast<int>(std::size(events.items)) - needed)
        return false;

    auto append = [&](Kind kind, Player actor) {
        events.items[events.count++] = {state.tick, kind, static_cast<int>(actor),
                                        state.ball.position, 0.0};
    };
    if (result.call == Call::Point) {
        append(Kind::point, result.winner);
        if (result.gameWon) append(Kind::game, result.winner);
        if (result.matchWon) append(Kind::match, result.winner);
    } else {
        append(Kind::let, score.server);
    }
    return true;
}

TickResult interruptPlay(Match& rules, Snapshot& state, Events& events, Player unready) noexcept {
    const auto& score = rules.score();
    if (!rules.live() || state.phase != tt::Phase::rally ||
        state.server != static_cast<int>(score.server) ||
        state.score[0] != static_cast<int>(score.points.a) ||
        state.score[1] != static_cast<int>(score.points.b) ||
        state.games[0] != static_cast<int>(score.games.a) ||
        state.games[1] != static_cast<int>(score.games.b)) return {Status::InvalidSequence};
    if (events.count < 0 || events.count > static_cast<int>(std::size(events.items)) ||
        !std::isfinite(state.ball.position.x) || !std::isfinite(state.ball.position.y) ||
        !std::isfinite(state.ball.position.z)) return {Status::BadContact};
    if (events.count == static_cast<int>(std::size(events.items))) return {Status::Overflow};
    for (int i = 0; i < events.count; ++i)
        if (!detail::rawContact(events.items[i], state.tick)) return {Status::BadContact};
    auto candidate = rules;
    const auto action = unready == Player::None ? Action::Interrupt : Action::ReceiverUnready;
    const auto call = candidate.apply({state.tick, action, unready});
    if (!call.accepted()) return {Status::InvalidSequence};
    auto next = state;
    if (!publish(candidate, call, next, events)) return {Status::Overflow};
    rules = candidate;
    state = next;
    return {Status::Ok, call};
}

TickResult consumeContacts(Match& rules, Snapshot& snapshot, Events& events,
                           const Toss* service, Flight preBounce, View view) noexcept {
    if (events.count < 0 || events.count > static_cast<int>(std::size(events.items)))
        return {Status::BadContact};
    if (events.count == 0) return {Status::Ok};
    auto candidate = rules;
    auto next = snapshot;
    auto buffer = events;
    Decision last{};
    for (int i = 0; i < events.count; ++i) {
        const auto& raw = events.items[i];
        if (!detail::rawContact(raw, snapshot.tick)) return {Status::BadContact};
        // The first decisive contact wins. Further same-tick physics events
        // belong to the dead ball and may never advance the next point.
        if (last.rallyEnded()) continue;
        // Collapse exact adjacent duplicates only. Contact pairs that
        // differ still require the solver's stroke/intent classification.
        if (i > 0 && raw.kind == Kind::paddle) {
            const auto& prev = events.items[i - 1];
            if (prev.kind == raw.kind && prev.side == raw.side && prev.speed == raw.speed &&
                prev.position.x == raw.position.x && prev.position.y == raw.position.y &&
                prev.position.z == raw.position.z) continue;
        }
        const auto position = courtVector(candidate, raw.position, view);
        Event event{raw.tick, Action::Out, static_cast<Player>(raw.side)};
        switch (raw.kind) {
        case Kind::serve:
            event.action = candidate.config().mode == Mode::RallyPractice
                ? Action::Feed : Action::TossBall;
            break;
        case Kind::paddle:
            event.action = Action::Strike;
            if (candidate.phase() == Phase::Tossing) {
                if (!service) return {Status::MissingToss};
                event.toss = *service;
            } else if (candidate.phase() != Phase::Playable && candidate.live()
                       && candidate.nextHitter() == event.player) {
                // Raw paddle events report a contact point. Leave a
                // radius of uncertainty unless the engine supplies the
                // measured centre and its flight classification.
                constexpr double radius = 0.02;
                const double endZ = event.player == candidate.score().nearEnd
                    ? position.z : -position.z;
                const bool above = position.y > 0.76 + radius &&
                    std::abs(position.x) <= 0.7625 - radius &&
                    std::abs(endZ) <= 1.37 - radius;
                if (endZ > 1.37 + radius) event.action = Action::Out;
                else if (above || preBounce == Flight::AboveSurface || preBounce == Flight::TowardsSurface)
                    event.action = Action::Obstruction;
                else if (preBounce == Flight::AwayFromSurface)
                    event.action = Action::Out;
                else return {Status::NeedsTrajectory};
            }
            break;
        case Kind::table:
            event.action = position.y > 0.76 ? Action::TopBounce : Action::Out;
            event.player = occupant(candidate, position.z);
            if (event.action == Action::TopBounce) {
                event.placement = placementAt(position);
                if (!event.placement) return {Status::BadContact};
            }
            break;
        case Kind::net: event.action = Action::Net; break;
        case Kind::floor: event.action = Action::Out; break;
        default: return {Status::BadContact};
        }
        last = candidate.apply(event);
        if (!last.accepted()) return {Status::InvalidSequence};
        if (!publish(candidate, last, next, buffer)) return {Status::Overflow};
    }
    rules = candidate;
    snapshot = next;
    events = buffer;
    return {Status::Ok, last};
}

} // namespace tt::match
