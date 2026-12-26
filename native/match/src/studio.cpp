#include "match/studio.hpp"
#include <iterator>

namespace tt::match {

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
    if (result.call == Call::Point) state.phase = tt::Phase::point;
    if (result.gameWon) state.phase = tt::Phase::game;
    if (result.matchWon) state.phase = tt::Phase::match;

    if (!result.rallyEnded() || result.call == Call::Drill) return true;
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

} // namespace tt::match
