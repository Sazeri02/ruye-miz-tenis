#pragma once

#include "match/umpire.hpp"
#include <array>
#include <cstddef>

namespace tt::match {

// Counters use stable identity, irrespective of the camera or current end.
struct Counts {
    std::uint64_t a = 0, b = 0;
    std::uint64_t get(Player p) const { return p == Player::A ? a : p == Player::B ? b : 0; }
    void add(Player p) { if (p == Player::A) ++a; else if (p == Player::B) ++b; }
    std::uint64_t total() const { return a + b; }
};

// Opportunities and conversions belong to the leader, saves to the
// defending player. Only a scored point spends an opportunity.
struct Opportunities {
    Counts chances{}, converted{}, saved{};
    void award(Player leader, Player winner) {
        if (!valid(leader)) return;
        chances.add(leader);
        if (leader == winner) converted.add(winner);
        else saved.add(winner);
    }
};

// A replay key, not a copy of the ball trajectory. Intersect with
// engine history before seeking. Tick zero is a valid beginning.
struct Exchange {
    Tick attempt, begin, end;
    std::uint32_t strokes, returns;
    Player winner;
};

// Classify the first return independently of who eventually won. Only
// committed singles points count. An attempted swing without a legal
// strike is unreturned. Obstruction and sanctions have separate rulings.
enum class Opening { Other, ServiceFault, Unreturned, Failed, Returned };

inline Opening opening(const Replay& r) {
    if (r.mode != Mode::Singles || r.call != Call::Point) return Opening::Other;
    if (r.receiverBounce) {
        if (r.returns) return Opening::Returned;
        if (r.strokes == 1 && r.reason == Reason::NoReturn) return Opening::Unreturned;
        if (r.strokes == 2 && (r.reason == Reason::BadReturn || r.reason == Reason::ThroughNet))
            return Opening::Failed;
    } else {
        switch (r.reason) {
        case Reason::ThroughNet: case Reason::BadPalm: case Reason::TossLow:
        case Reason::TossDirection: case Reason::TossSpin: case Reason::TossPosition:
        case Reason::Hidden: case Reason::FreeArm: case Reason::NotFalling:
        case Reason::Doubtful: case Reason::MissedToss: case Reason::BadServe:
            return Opening::ServiceFault;
        default: break;
        }
    }
    return Opening::Other;
}

struct Statistics {
    // Runs span consecutive points within a game. Lets and warnings
    // preserve the run. A new game always starts at zero.
    Counts bestRun{};
    Player lastWinner = Player::None;
    Tick run = 0;
    std::optional<Exchange> longest;
    Tick strokes = 0, returns = 0;
    std::uint32_t mostStrokes = 0;
    Opportunities gamePoints{}, matchPoints{};
    Counts points{}, servicePoints{}, serviceWon{}, receiveWon{};
    Counts serviceFaults{}, serviceLets{}, warnings{};
    // Receiver identity. These exclude service faults and sanctions which
    // ended the opening before its result was known.
    Counts unreturned{}, failedReturns{}, returned{};
    Tick lets = 0, deuceTies = 0;
    Counts extendedPoints{}, extendedGames{};

    void include(const Replay& r, Pressure stakes) {
        const Player server = r.before.server;
        if (r.call == Call::Warning) {
            warnings.add(server);
            return;
        }
        if (r.call == Call::Let) {
            ++lets;
            if (r.reason == Reason::NetServe) serviceLets.add(server);
            return;
        }
        if (r.call != Call::Point) return;
        if (r.after.levelAtDeuce()) ++deuceTies;
        if (r.before.deuce()) {
            extendedPoints.add(r.winner);
            if (r.gameWon) extendedGames.add(r.winner);
        }
        gamePoints.award(stakes.gamePoint, r.winner);
        matchPoints.award(stakes.matchPoint, r.winner);
        // Count approved strikes on scored points, including a missed
        // return. Rank by successful returns, keeping the first tie.
        // A point ending in a missed shot can have more strikes than
        // another with the same count of successful returns.
        if (r.strokes > mostStrokes) mostStrokes = r.strokes;
        strokes += r.strokes;
        returns += r.returns;
        if (r.receiverBounce && (!longest || longest->returns < r.returns))
            longest = Exchange{r.id, r.begin, r.end, r.strokes, r.returns, r.winner};
        run = r.before.points.total() && r.winner == lastWinner ? run + 1 : 1;
        lastWinner = r.winner;
        if (run > bestRun.get(r.winner)) bestRun.add(r.winner);
        points.add(r.winner);
        servicePoints.add(server);
        if (r.winner == server) serviceWon.add(server);
        else receiveWon.add(r.winner);
        const auto receiver = other(server);
        switch (opening(r)) {
        case Opening::ServiceFault: serviceFaults.add(server); break;
        case Opening::Unreturned: unreturned.add(receiver); break;
        case Opening::Failed: failedReturns.add(receiver); break;
        case Opening::Returned: returned.add(receiver); break;
        case Opening::Other: break;
        }
    }
};

enum class Observation { Recorded, Unchanged, Gap, Rewind, Conflict, Incompatible };

// Optional observer. Keep beside the simulation checkpoint. It never infers
// a score from raw contacts and never mutates the authoritative Match.
template<std::size_t Capacity = 7>
class Report {
    Config config_;
    std::array<Statistics, Capacity> lines_{};
    Statistics total_{};
    Pair games_{};
    Tick last_ = 0, begin_ = 0, end_ = 0;
    Player lastAward_ = Player::None;
    Reason lastReason_ = Reason::None;
    std::size_t count_ = 0;
    Player winner_ = Player::None;
public:
    explicit Report(const Match& rules) : config_(rules.config()) {}
    bool supported() const {
        return config_.supported() && config_.mode == Mode::Singles && config_.bestOf <= Capacity;
    }
    const Statistics& totals() const { return total_; }
    Pair games() const { return games_; }
    Player winner() const { return winner_; }
    Tick attempts() const { return last_; }

    // Game numbers are one-based. A game appears on its first decision.
    const Statistics* game(std::size_t number) const {
        return number && number <= count_ ? &lines_[number - 1] : nullptr;
    }

    // Call after a committed decision. Reject discontinuities rather than
    // generating a plausible but incomplete report from a late snapshot.
    // Unchanged identifies the same ruling on the current timeline.
    // Always restore this observer with the world on a seek. Matching
    // award metadata cannot identify every possible replay branch.
    Observation poll(const Match& rules) {
        const auto& c = rules.config();
        const auto& r = rules.lastRally();
        const auto& before = r.before;
        if (!supported() || c.mode != config_.mode || c.seed != config_.seed ||
            c.nearEnd != config_.nearEnd || c.firstServer != config_.firstServer ||
            c.bestOf != config_.bestOf) return Observation::Incompatible;
        if (r.id < last_) return Observation::Rewind;
        if (r.id == last_) {
            if (r.begin != begin_ || r.end != end_ || r.winner != lastAward_ || r.reason != lastReason_)
                return Observation::Conflict;
            return Observation::Unchanged;
        }
        if (r.id != last_ + 1) return Observation::Gap;
        if (valid(winner_) || (last_ && r.begin <= end_) ||
            before.games.a != games_.a || before.games.b != games_.b ||
            before.game != games_.total() + 1 || before.game > Capacity)
            return Observation::Conflict;
        auto& line = lines_[before.game - 1];
        if (line.points.a != before.points.a || line.points.b != before.points.b)
            return Observation::Conflict;
        const auto stakes = pressure(before, c.bestOf);
        line.include(r, stakes);
        total_.include(r, stakes);
        count_ = before.game;
        games_ = r.after.games;
        if (r.matchWon) winner_ = r.winner;
        last_ = r.id;
        begin_ = r.begin;
        end_ = r.end;
        lastAward_ = r.winner;
        lastReason_ = r.reason;
        return Observation::Recorded;
    }

    bool record(const Match& rules) {
        return poll(rules) == Observation::Recorded;
    }
};

} // namespace tt::match
