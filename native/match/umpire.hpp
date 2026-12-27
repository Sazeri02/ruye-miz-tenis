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

struct Pressure {
    Player gamePoint = Player::None;
    Player matchPoint = Player::None;
};

// Evaluate the next point from a live score, before the award. A tied
// deuce score offers neither player an immediate chance to win.
inline Pressure pressure(const Score& s, unsigned bestOf) {
    const auto a = s.points.a, b = s.points.b;
    if ((a < 10 && b < 10) || a == b) return {};
    if (valid(gameWinner(s.points))) return {};
    const auto leader = a > b ? Player::A : Player::B;
    return {leader, s.games.get(leader) == bestOf / 2 ? leader : Player::None};
}

namespace detail {
// A coherent score alone cannot justify a call. Use only facts retained
// by the singles record. A net service can end on a receiver obstruction
// without ever getting a second bounce (ITTF 2.9.1.1).
inline bool recordedDecision(const Replay& r) {
    const auto server = r.before.server;
    const auto receiver = other(server);
    const bool point = r.call == Call::Point;
    const bool let = r.call == Call::Let;
    if (bool(r.serviceStrike) != bool(r.strokes) ||
        r.receiverReturns != r.returns / 2 + r.returns % 2) return false;
    const auto fault = r.serviceStrike ? reviewToss(r.strokeToss).primary : Reason::None;
    if (fault != Reason::None) {
        return r.reason == fault && r.serviceStrike == r.end && r.strokes == 1 &&
               !r.lastBounce && !r.nets && ((point && r.winner == receiver) ||
               (fault == Reason::Doubtful && r.call == Call::Warning));
    }
    const auto striker = r.strokes % 2 ? server : receiver;
    const bool serving = r.strokes == 1 && !r.receiverBounce;
    const bool returning = r.receiverBounce && r.strokes >= 2 && r.returns == r.strokes - 2;
    switch (r.reason) {
    case Reason::NetServe:
        return let && r.strokes == 1 && r.nets && r.lastNet >= r.serviceStrike &&
               (!r.receiverBounce || r.receiverBounce == r.end);
    case Reason::MissedToss: return point && !r.strokes && r.winner == receiver;
    case Reason::BadServe: return point && serving && r.winner == receiver;
    case Reason::BadReturn: return point && returning && r.winner == other(striker);
    case Reason::ThroughNet: return point && (serving || returning) && r.winner == other(striker);
    case Reason::NoReturn:
        return point && r.receiverBounce && r.strokes && r.returns == r.strokes - 1 &&
               r.winner == striker;
    case Reason::Obstruction:
        return point && ((serving && !r.nets) || returning) && r.winner == striker;
    case Reason::ReturnLimit:
        return point && r.before.expedite && r.receiverReturns == 13 && r.returns == 25 &&
               r.strokes == 26 && r.lastBounce == r.end && r.winner == receiver;
    case Reason::DoubleHit: return point && r.strokes && r.winner == other(striker);
    case Reason::NetTouch: case Reason::HandTouch: case Reason::Moved: case Reason::Blade:
        return point;
    case Reason::Unready: return let && r.strokes <= 1;
    case Reason::WrongServer: return let && !r.strokes && r.begin == r.end;
    case Reason::Expedite: case Reason::Interruption: return let;
    default: return false;
    }
}

inline Cue announce(const Score& s, const Decision& d, Player previousServer, unsigned bestOf) {
    Cue result{};
    const bool scorePoint = d.call == Call::Point;
    result.raiseHand = d.call == Call::Let || d.call == Call::Warning;
    if (!scorePoint && !result.raiseHand && d.call != Call::GameStarted && !d.expediteStarted)
        return result;
    result.first = d.gameWon ? d.winner : s.server;
    result.firstPoints = s.points.get(result.first);
    result.secondPoints = s.points.get(other(result.first));
    if (d.gameWon) return result;

    const bool changed = scorePoint && previousServer != s.server;
    if (d.call == Call::GameStarted || changed || (d.expediteStarted && !result.raiseHand))
        result.signalServer = s.server;
    result.towelBreak = scorePoint && (d.changedEnds || s.points.total() % 6 == 0);
    result.levelAtDeuce = s.levelAtDeuce();
    const auto next = pressure(s, bestOf);
    result.gamePoint = next.gamePoint;
    result.matchPoint = next.matchPoint;
    return result;
}

} // namespace detail

inline Cue cue(const Match& rules, const Decision& d) {
    if (rules.config().mode != Mode::Singles) return {};
    return detail::announce(rules.score(), d, rules.lastRally().before.server, rules.config().bestOf);
}

// Call a previously committed decision without consulting a later score
// or guessing the match length from the current number of games.
inline std::optional<Cue> archivedCue(const Replay& r) {
    if (!r.id || r.mode != Mode::Singles || r.bestOf % 2 == 0 ||
        !valid(r.before.server) || !valid(r.after.server) || r.begin > r.end ||
        r.before.game != r.after.game || !r.after.game || r.after.game > r.bestOf)
        return std::nullopt;
    if (r.call == Call::Point) {
        if (!valid(r.winner) || (r.matchWon && !r.gameWon)) return std::nullopt;
    } else if ((r.call != Call::Let && r.call != Call::Warning) ||
               r.winner != Player::None || r.gameWon || r.matchWon) return std::nullopt;
    if (!detail::recordedDecision(r)) return std::nullopt;
    const auto& before = r.before;
    const auto& after = r.after;
    if (before.games.total() + 1 != before.game || valid(gameWinner(before.points)) ||
        before.games.a > r.bestOf / 2 || before.games.b > r.bestOf / 2) return std::nullopt;
    // With ordinary service the opening draw and score determine
    // the turn. Expedite can start between points or after a let,
    // so its turn also needs the preceding record.
    if (r.firstServer != Player::None) {
        if (!valid(r.firstServer)) return std::nullopt;
        const auto n = before.points.total();
        const auto changes = before.deuce() ? 10 + (n - 20) : n / 2;
        const auto opener = gameOpener(r.firstServer, before.game);
        if (!before.expedite &&
            before.server != (changes % 2 ? other(opener) : opener)) return std::nullopt;
    }
    for (Player side : {Player::A, Player::B}) {
        const auto scored = r.winner == side;
        if (std::uint64_t{before.points.get(side)} + scored != after.points.get(side) ||
            std::uint64_t{before.games.get(side)} + (scored && r.gameWon) != after.games.get(side))
            return std::nullopt;
    }
    const bool switchEnds = r.call == Call::Point && changesEnds(after, r.bestOf, r.winner);
    if (!valid(before.nearEnd) || r.changedEnds != switchEnds ||
        after.nearEnd != (switchEnds ? other(before.nearEnd) : before.nearEnd)) return std::nullopt;
    // Mid-rally adoption of expedite is a let. Between-rally adoption
    // changes the next attempt's starting state, not the previous record.
    if (r.reason == Reason::Expedite) {
        if (r.call != Call::Let || before.expedite || !after.expedite || before.points.total() >= 18)
            return std::nullopt;
    } else if (before.expedite != after.expedite) return std::nullopt;
    const bool rotates = r.call == Call::Point && !r.gameWon && rotatesService(after);
    if (gameWinner(after.points) != (r.gameWon ? r.winner : Player::None) ||
        r.matchWon != (after.games.get(r.winner) > r.bestOf / 2) ||
        after.server != (rotates ? other(before.server) : before.server)) return std::nullopt;
    const Decision decision{r.call, r.reason, r.winner, r.gameWon, r.matchWon, r.changedEnds,
                            r.reason == Reason::Expedite};
    return detail::announce(r.after, decision, r.before.server, r.bestOf);
}

} // namespace tt::match
