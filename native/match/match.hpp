#pragma once

#include "contracts/studio.hpp"
#include <cstdint>
#include <optional>

namespace tt::match {

using Tick = std::uint64_t;
enum class Player : std::uint8_t { A, B, None };
constexpr Player other(Player p) {
    return p == Player::A ? Player::B : p == Player::B ? Player::A : Player::None;
}
constexpr bool valid(Player p) { return p == Player::A || p == Player::B; }

struct Pair {
    std::uint32_t a = 0, b = 0;
    constexpr std::uint32_t get(Player p) const {
        return p == Player::A ? a : p == Player::B ? b : 0;
    }
    void add(Player p) { if (p == Player::A) ++a; else if (p == Player::B) ++b; }
    constexpr std::uint64_t total() const { return std::uint64_t{a} + b; }
};

enum class Mode : std::uint8_t { Singles, ServePractice, RallyPractice };
struct Config {
    unsigned bestOf = 5;
    Player firstServer = Player::A;
    Player nearEnd = Player::A;
    Mode mode = Mode::Singles;
    std::uint32_t seed = 0;
    constexpr bool supported() const {
        return bestOf % 2 == 1 && valid(firstServer) && valid(nearEnd)
            && mode <= Mode::RallyPractice;
    }
};

// Accumulate these observations over the whole toss, through racket contact.
// 'near vertical' is an umpire judgement, not an invented angular law.
struct Toss {
    std::int32_t riseMm = 0;
    bool openStationaryPalm = false;
    bool nearVertical = false;
    bool spinFree = false;
    bool behindEnd = false;
    bool aboveSurface = false;
    bool visible = false;
    bool freeArmClear = false;
    bool falling = false;
    bool doubtful = false;
};

enum class Phase : std::uint8_t {
    Ready, Tossing, ServerBounce, ReceiverBounce, Playable, ReturnFlight, BetweenGames, Complete, Timeout
};
enum class Action : std::uint8_t {
    TossBall, Strike, TopBounce, Net, Out, ThroughNet, Obstruction,
    DeliberateDouble, PlayerNet, FreeHandOnTop, TableMoved, IllegalBlade,
    ReceiverUnready, Interrupt, NextGame, Feed, GameClock, RequestExpedite,
    RequestTimeout, Resume, IntervalTick
};
// Millimetres on the destination half, as seen by the striker. Positive
// rightMm is the striker's right. depthMm starts at the net. The half-width
// of 762.5 mm rounds to 763 mm at the edge.
struct Placement {
    std::int16_t rightMm = 0, depthMm = 0;
    constexpr bool valid() const {
        return rightMm >= -763 && rightMm <= 763 && depthMm >= 0 && depthMm <= 1370;
    }
};

struct Event {
    Tick tick;
    Action action;
    Player player = Player::None; // actor, or occupant of the court on a bounce
    Toss toss{};                  // required on the service strike
    Tick activeTicks = 0;         // cumulative play time this game for GameClock
    std::optional<Placement> placement = std::nullopt; // on a top bounce
};

enum class Reason : std::uint8_t {
    None, BadPalm, TossLow, TossDirection, TossSpin, TossPosition, Hidden,
    FreeArm, NotFalling, Doubtful, MissedToss, BadServe, NetServe, Unready,
    Interruption, WrongServer, BadReturn, NoReturn, Obstruction, DoubleHit,
    NetTouch, HandTouch, Moved, Blade, ThroughNet, ServeLanded, Expedite, ReturnLimit, BadFeed
};
enum class Call : std::uint8_t { Rejected, Continue, Let, Warning, Point, Drill, GameStarted, Clock, Timeout, Resume, RetryFeed };

// A review reports every observed defect but retains one ordered ruling.
// A doubtful observation can only prompt a warning in the absence of a
// definite fault. Repeated doubtful serves are adjudicated by Match.
struct TossReview {
    Reason primary = Reason::None;
    std::uint16_t issues = 0;
    constexpr bool includes(Reason r) const {
        return r >= Reason::BadPalm && r <= Reason::Doubtful && (issues & (1u << unsigned(r)));
    }
};

constexpr TossReview reviewToss(const Toss& t) {
    TossReview review;
    auto flag = [&](bool failed, Reason r) {
        if (!failed) return;
        if (review.primary == Reason::None) review.primary = r;
        review.issues |= 1u << unsigned(r);
    };
    flag(!t.openStationaryPalm, Reason::BadPalm);
    flag(t.riseMm < 160, Reason::TossLow);
    flag(!t.nearVertical, Reason::TossDirection);
    flag(!t.spinFree, Reason::TossSpin);
    flag(!t.behindEnd || !t.aboveSurface, Reason::TossPosition);
    flag(!t.visible, Reason::Hidden);
    flag(!t.freeArmClear, Reason::FreeArm);
    flag(!t.falling, Reason::NotFalling);
    flag(t.doubtful, Reason::Doubtful);
    return review;
}

struct Score {
    Pair points{}, games{};
    Player server = Player::A;
    Player nearEnd = Player::A;
    std::uint32_t game = 1;
    bool expedite = false;
    // The one-service rotation continues through advantage scores.
    bool deuce() const { return points.a >= 10 && points.b >= 10; }
    bool levelAtDeuce() const { return deuce() && points.a == points.b; }
};
inline Player gameWinner(Pair points) {
    const auto high = points.a > points.b ? Player::A : Player::B;
    const auto won = points.get(high);
    return won >= 11 && won - points.get(other(high)) >= 2 ? high : Player::None;
}

// Evaluate after a point, before the next rally. Game end is handled
// separately because the next game's opener depends on the draw.
inline bool rotatesService(const Score& s) {
    return s.expedite || s.deuce() || s.points.total() % 2 == 0;
}

inline bool changesEnds(const Score& s, unsigned bestOf, Player winner) {
    return s.game == bestOf && s.points.get(winner) == 5 && s.points.get(other(winner)) < 5;
}

constexpr Player gameOpener(Player firstServer, unsigned game) {
    return game % 2 ? firstServer : other(firstServer);
}

struct Replay {
    Tick id = 0, begin = 0, end = 0;
    Mode mode = Mode::Singles;
    Player firstServer = Player::None; // Original draw, absent on older records.
    unsigned bestOf = 0; // Unknown on legacy records. Required for match-point calls.
    std::uint32_t seed = 0, strokes = 0, returns = 0, nets = 0;
    std::uint32_t receiverReturns = 0;
    // The initial attempt may legitimately start at tick 0. Absent contacts are
    // distinct from zero so a missed toss cannot create a replay marker.
    std::optional<Tick> serviceStrike, serverBounce, receiverBounce, lastStrike;
    std::optional<Tick> lastBounce, lastNet;
    // Preserve the receive across subsequent contacts, including passive
    // blade collisions when the server has not requested another swing.
    std::optional<Tick> firstReturnStrike, firstReturnBounce;
    bool firstReturnNet = false;
    std::optional<Placement> openingPlacement, firstReturnPlacement;
    Toss strokeToss{};
    bool gameWon = false, matchWon = false, changedEnds = false;
    Score before{}, after{};
    Call call = Call::Rejected;
    Reason reason = Reason::None;
    Player winner = Player::None;
};
struct Decision {
    Call call = Call::Rejected;
    Reason reason = Reason::None;
    Player winner = Player::None;
    bool gameWon = false, matchWon = false, changedEnds = false;
    bool expediteStarted = false;
    bool accepted() const { return call != Call::Rejected; }
    bool rallyEnded() const {
        return call == Call::Let || call == Call::Warning || call == Call::Point ||
               call == Call::Drill || call == Call::RetryFeed;
    }
};

// ITTF 3.4.4.2. Requests by both players at the same tick are simultaneous.
// The wall-clock timeout runs separately from active play used for expedite.
class TimeoutState {
public:
    static constexpr Tick limit = 60 * tt::Hz;
    bool available(Player p) const { return valid(p) && !used_.get(p); }
    bool waiting(Player p) const { return requested_.get(p) && !ready_.get(p); }
    Tick remaining(Tick now) const {
        if (!requested_.total() || now < start_ || now - start_ >= limit) return 0;
        return limit - (now - start_);
    }
private:
    friend class Match;
    Tick start_ = 0;
    Pair used_{}, requested_{}, ready_{};
};

class Match {
public:
    explicit Match(Config config = {}) : config_(config) {
        score_.server = config.firstServer;
        score_.nearEnd = config.nearEnd;
    }
    const TimeoutState& timeout() const { return timeout_; }
    const Config& config() const { return config_; }
    const Score& score() const { return score_; }
    Phase phase() const { return phase_; }
    Player nextHitter() const { return hitter_; }
    const Replay& lastRally() const { return last_; }
    const Replay& currentRally() const { return current_; }
    bool live() const { return phase_ >= Phase::Tossing && phase_ <= Phase::ReturnFlight; }

    // Only raw blade samples can repeat a stroke. Typed strikes remain
    // turn-checked, and a deliberate double requires an umpire observation.
    bool repeatsStroke(Tick tick, Player actor) const {
        return live() && tick >= tick_ && current_.lastStrike && actor == other(hitter_);
    }

    Decision apply(const Event& event) {
        if (!config_.supported() || event.tick < tick_ || phase_ == Phase::Complete) return {};
        auto result = dispatch(event);
        if (result.accepted()) tick_ = event.tick;
        return result;
    }

private:
    Config config_;
    Score score_{};
    Phase phase_ = Phase::Ready;
    Player hitter_ = Player::None;
    Pair warnings_{};
    TimeoutState timeout_{};
    Tick tick_ = 0, activeTicks_ = 0;
    Replay current_{}, last_{};

    Decision finish(Tick tick, Reason reason, Player winner = Player::None) {
        Decision result{Call::Let, reason, winner};
        phase_ = Phase::Ready;
        hitter_ = Player::None;
        if (reason == Reason::BadFeed) {
            result.call = Call::RetryFeed;
        } else if (valid(winner)) {
            if (config_.mode == Mode::Singles) {
                result.call = Call::Point;
                scorePoint(result);
            } else {
                result.call = Call::Drill;
            }
        } else if (reason == Reason::Doubtful) {
            warnings_.add(score_.server);
            result.call = Call::Warning;
        }
        current_.end = tick;
        current_.call = result.call;
        current_.reason = reason;
        current_.winner = winner;
        current_.gameWon = result.gameWon;
        current_.matchWon = result.matchWon;
        current_.changedEnds = result.changedEnds;
        current_.after = score_;
        last_ = current_;
        current_ = {};
        return result;
    }
    void scorePoint(Decision& result) {
        auto winner = result.winner;
        score_.points.add(winner);
        if (gameWinner(score_.points) == winner) {
            score_.games.add(winner);
            result.gameWon = true;
            result.matchWon = score_.games.get(winner) > config_.bestOf / 2;
            phase_ = result.matchWon ? Phase::Complete : Phase::BetweenGames;
            return;
        }
        if (changesEnds(score_, config_.bestOf, winner)) {
            score_.nearEnd = other(score_.nearEnd);
            result.changedEnds = true;
        }
        if (rotatesService(score_))
            score_.server = other(score_.server);
    }
    Decision start(const Event& e) {
        // At 240 Hz separate rallies cannot start in the same physics tick.
        // A retried raw batch must never consume the next service turn.
        if (last_.id && e.tick == last_.end) return {};
        const bool drill = config_.mode == Mode::RallyPractice;
        if (e.action != (drill ? Action::Feed : Action::TossBall) || !valid(e.player)) return {};
        current_.id = last_.id + 1;
        current_.mode = config_.mode;
        current_.firstServer = config_.firstServer;
        current_.bestOf = config_.bestOf;
        current_.seed = config_.seed;
        current_.begin = e.tick;
        current_.before = score_;
        if (e.player != score_.server) return finish(e.tick, Reason::WrongServer);
        hitter_ = drill ? other(e.player) : e.player;
        phase_ = drill ? Phase::ReturnFlight : Phase::Tossing;
        return {Call::Continue};
    }
    Decision strike(const Event& e) {
        if (!valid(e.player)) return {};
        if (phase_ == Phase::Tossing) {
            if (e.player != score_.server) return {};
            ++current_.strokes;
            current_.strokeToss = e.toss;
            current_.serviceStrike = current_.lastStrike = e.tick;
            const auto reason = reviewToss(e.toss).primary;
            if (reason == Reason::Doubtful && !warnings_.get(e.player))
                return finish(e.tick, reason);
            if (reason != Reason::None) return finish(e.tick, reason, other(e.player));
            phase_ = Phase::ServerBounce;
        } else if (phase_ == Phase::Playable && e.player == hitter_) {
            ++current_.strokes;
            current_.lastStrike = e.tick;
            if (!current_.returns) current_.firstReturnStrike = e.tick;
            phase_ = Phase::ReturnFlight;
        } else {
            // A second raw contact isn't proof of intent. Report deliberate
            // doubles separately. A volley requires an obstruction observation.
            return {};
        }
        hitter_ = other(e.player);
        return {Call::Continue};
    }
    Decision miss(Tick tick, Reason reason) {
        if (config_.mode == Mode::RallyPractice && !current_.strokes)
            return finish(tick, Reason::BadFeed);
        return finish(tick, reason, hitter_);
    }
    Decision bounce(const Event& e) {
        if (!valid(e.player) || (e.placement && !e.placement->valid())) return {};
        current_.lastBounce = e.tick;
        switch (phase_) {
        case Phase::Tossing: return finish(e.tick, Reason::MissedToss, other(score_.server));
        case Phase::ServerBounce:
            if (e.player != score_.server) return finish(e.tick, Reason::BadServe, hitter_);
            current_.serverBounce = e.tick;
            phase_ = Phase::ReceiverBounce;
            break;
        case Phase::ReceiverBounce:
            if (e.player != hitter_) return finish(e.tick, Reason::BadServe, hitter_);
            current_.receiverBounce = e.tick;
            if (current_.nets) return finish(e.tick, Reason::NetServe);
            current_.openingPlacement = e.placement;
            if (config_.mode == Mode::ServePractice)
                return finish(e.tick, Reason::ServeLanded, score_.server);
            phase_ = Phase::Playable;
            break;
        case Phase::ReturnFlight:
            if (e.player != hitter_) return miss(e.tick, Reason::BadReturn);
            // Feed isn't a player's return. Only a legal landing completes one.
            if (current_.strokes == 0) current_.openingPlacement = e.placement;
            else if (++current_.returns == 1) {
                current_.firstReturnPlacement = e.placement;
                current_.firstReturnBounce = e.tick;
            }
            if (hitter_ == score_.server && ++current_.receiverReturns == 13 && score_.expedite)
                return finish(e.tick, Reason::ReturnLimit, other(score_.server));
            phase_ = Phase::Playable;
            break;
        case Phase::Playable: return finish(e.tick, Reason::NoReturn, other(hitter_));
        default: return {};
        }
        return {Call::Continue};
    }
    Decision expedite(const Event& e) {
        if (config_.mode != Mode::Singles) return {};
        if (score_.expedite && e.action == Action::RequestExpedite) return {};
        if (e.action == Action::GameClock) {
            if (e.activeTicks < activeTicks_) return {};
            activeTicks_ = e.activeTicks;
            if (score_.expedite || activeTicks_ < 600 * tt::Hz || score_.points.total() >= 18)
                return {Call::Clock};
        } else if (score_.points.total() >= 18) {
            return {};
        }
        score_.expedite = true;
        Decision result{Call::Continue, Reason::Expedite};
        if (live()) {
            result = finish(e.tick, Reason::Expedite);
        } else if (last_.id && last_.before.game == score_.game) {
            // Between rallies, use the preceding receiver even after a let.
            score_.server = other(last_.before.server);
        }
        result.expediteStarted = true;
        return result;
    }
    Decision interval(const Event& e) {
        if (e.action == Action::RequestTimeout) {
            const bool first = phase_ == Phase::Ready;
            const bool simultaneous = phase_ == Phase::Timeout && e.tick == timeout_.start_;
            if ((!first && !simultaneous) || config_.mode != Mode::Singles ||
                !last_.id || last_.before.game != score_.game || !timeout_.available(e.player))
                return {};
            timeout_.start_ = e.tick;
            timeout_.used_.add(e.player);
            timeout_.requested_.add(e.player);
            phase_ = Phase::Timeout;
            return {Call::Timeout};
        }
        if (e.action == Action::Resume) {
            if (!timeout_.waiting(e.player)) return {};
            timeout_.ready_.add(e.player);
        } else if (e.action != Action::IntervalTick) {
            return {};
        }
        if (timeout_.remaining(e.tick) && timeout_.ready_.total() < timeout_.requested_.total())
            return {Call::Clock};
        timeout_.requested_ = timeout_.ready_ = Pair{};
        phase_ = Phase::Ready;
        return {Call::Resume};
    }
    Decision dispatch(const Event& e) {
        if (phase_ == Phase::Timeout || e.action == Action::RequestTimeout)
            return interval(e);
        if (phase_ != Phase::BetweenGames &&
            (e.action == Action::GameClock || e.action == Action::RequestExpedite))
            return expedite(e);
        if (phase_ == Phase::Ready) return start(e);
        if (phase_ == Phase::BetweenGames) {
            if (e.action != Action::NextGame) return {};
            phase_ = Phase::Ready;
            score_.points = {};
            activeTicks_ = 0;
            ++score_.game;
            score_.server = gameOpener(config_.firstServer, score_.game);
            score_.nearEnd = other(score_.nearEnd);
            return {Call::GameStarted, Reason::None, Player::None, false, false, true};
        }
        switch (e.action) {
        case Action::Strike: return strike(e);
        case Action::TopBounce: return bounce(e);
        case Action::Interrupt: return finish(e.tick, Reason::Interruption);
        case Action::ReceiverUnready:
            if (e.player != other(score_.server) || current_.strokes > 1
                || config_.mode == Mode::RallyPractice) return {};
            return finish(e.tick, Reason::Unready);
        case Action::Net:
            current_.lastNet = e.tick;
            if (phase_ == Phase::ReturnFlight && current_.firstReturnStrike && !current_.returns)
                current_.firstReturnNet = true;
            ++current_.nets;
            if (phase_ == Phase::Tossing) return finish(e.tick, Reason::MissedToss, other(score_.server));
            return {Call::Continue};
        case Action::Out:
            if (phase_ == Phase::Tossing) return finish(e.tick, Reason::MissedToss, other(score_.server));
            if (phase_ == Phase::Playable) return finish(e.tick, Reason::NoReturn, other(hitter_));
            return miss(e.tick, phase_ == Phase::ReturnFlight ? Reason::BadReturn : Reason::BadServe);
        case Action::ThroughNet:
            if (phase_ == Phase::Playable || phase_ == Phase::Tossing) return {};
            return miss(e.tick, Reason::ThroughNet);
        case Action::Obstruction:
            if (e.player != hitter_ || phase_ == Phase::Tossing || phase_ == Phase::Playable) return {};
            if (phase_ != Phase::ReturnFlight && current_.nets) return finish(e.tick, Reason::NetServe);
            return finish(e.tick, Reason::Obstruction, other(e.player));
        default: break;
        }
        if (!valid(e.player)) return {};
        const auto winner = other(e.player);
        switch (e.action) {
        case Action::PlayerNet: return finish(e.tick, Reason::NetTouch, winner);
        case Action::FreeHandOnTop: return finish(e.tick, Reason::HandTouch, winner);
        case Action::TableMoved: return finish(e.tick, Reason::Moved, winner);
        case Action::IllegalBlade: return finish(e.tick, Reason::Blade, winner);
        case Action::DeliberateDouble:
            if (phase_ == Phase::Tossing || e.player == hitter_) return {};
            return finish(e.tick, Reason::DoubleHit, winner);
        default: return {};
        }
    }
};

} // namespace tt::match
