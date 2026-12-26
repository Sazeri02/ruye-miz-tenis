#pragma once

#include "match/match.hpp"

namespace tt::match {

// Language-neutral payload for commentary, graphics and hand signals.
// Score order follows the next server during play and the winner at game end.
struct Cue {
    Player first = Player::None;
    std::uint32_t firstPoints = 0, secondPoints = 0;
    Player signalServer = Player::None;
    Player gamePoint = Player::None;
    Player matchPoint = Player::None;
    bool levelAtDeuce = false;
    bool towelBreak = false;
    bool raiseHand = false;
};

inline Cue cue(const Match& rules, const Decision& d) {
    Cue result{};
    if (rules.config().mode != Mode::Singles) return result;
    const auto& s = rules.score();
    const bool scorePoint = d.call == Call::Point;
    result.raiseHand = d.call == Call::Let || d.call == Call::Warning;
    if (!scorePoint && !result.raiseHand && d.call != Call::GameStarted && !d.expediteStarted)
        return result;
    result.first = d.gameWon ? d.winner : s.server;
    result.firstPoints = s.points.get(result.first);
    result.secondPoints = s.points.get(other(result.first));
    if (d.gameWon) return result;

    const bool changed = scorePoint && rules.lastRally().before.server != s.server;
    if (d.call == Call::GameStarted || changed || (d.expediteStarted && !result.raiseHand))
        result.signalServer = s.server;
    result.towelBreak = scorePoint && (d.changedEnds || s.points.total() % 6 == 0);
    const auto a = s.points.a, b = s.points.b;
    result.levelAtDeuce = a == b && a >= 10;
    if ((a >= 10 || b >= 10) && a != b) {
        result.gamePoint = a > b ? Player::A : Player::B;
        if (s.games.get(result.gamePoint) == rules.config().bestOf / 2)
            result.matchPoint = result.gamePoint;
    }
    return result;
}

} // namespace tt::match
