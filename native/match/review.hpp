#pragma once

#include "match/umpire.hpp"
#include "match/studio.hpp"
#include <algorithm>
#include <array>
#include <cstddef>
#include <optional>
#include <iterator>

namespace tt::match {

// Reject stale markers, including a contact from the surrounding pre-roll.
// This checks replay metadata only. The match remains the scoring authority.
inline bool completed(const Replay& r) {
    if (!r.id || r.begin > r.end) return false;
    // A real final frame alone cannot prove the recorded starting
    // score. Check the transition too when the match format is known.
    if (r.mode == Mode::Singles && r.bestOf && !archivedCue(r)) return false;
    if (r.call == Call::RetryFeed) {
        if (r.mode != Mode::RallyPractice || r.reason != Reason::BadFeed || valid(r.winner))
            return false;
    } else if (r.call == Call::Point || r.call == Call::Drill) {
        if (!valid(r.winner)) return false;
    } else if ((r.call != Call::Let && r.call != Call::Warning) || r.winner != Player::None) {
        return false;
    }
    for (auto marker : {r.serviceStrike, r.serverBounce, r.receiverBounce,
                        r.lastStrike, r.lastBounce, r.lastNet,
                        r.firstReturnStrike, r.firstReturnBounce}) {
        if (marker && (*marker < r.begin || *marker > r.end)) return false;
    }
    // A return in singles requires a legal service landing. Practice
    // feeds start on the receiver's half and have no service markers.
    if (r.mode == Mode::Singles && r.bestOf) {
        if (bool(r.lastStrike) != bool(r.serviceStrike) ||
            bool(r.firstReturnStrike) != (r.strokes > 1) ||
            bool(r.firstReturnBounce) != (r.returns != 0) ||
            bool(r.lastNet) != (r.nets != 0)) return false;
        if ((r.strokes == 1 && r.lastStrike != r.serviceStrike) ||
            (r.strokes == 2 && r.lastStrike != r.firstReturnStrike) ||
            (r.firstReturnStrike && !r.receiverBounce) ||
            (r.receiverBounce && r.lastBounce < r.receiverBounce) ||
            (r.serverBounce && r.lastBounce < r.serverBounce)) return false;
        // Only the most recent return can still be in flight.
        const auto attempts = r.strokes ? r.strokes - 1 : 0;
        if (r.returns > attempts || attempts - r.returns > 1) return false;
    }
    if (r.serviceStrike && r.lastStrike < r.serviceStrike) return false;
    if (r.serverBounce && (!r.serviceStrike || r.serverBounce < r.serviceStrike)) return false;
    if (r.receiverBounce && (!r.serverBounce || r.receiverBounce < r.serverBounce)) return false;
    if (r.firstReturnStrike && (r.firstReturnStrike < r.receiverBounce ||
                                r.firstReturnStrike > r.lastStrike)) return false;
    if (r.firstReturnBounce && (!r.firstReturnStrike || r.firstReturnBounce < r.firstReturnStrike ||
                                r.firstReturnBounce > r.lastBounce)) return false;
    if (r.firstReturnNet && (!r.firstReturnStrike || r.lastNet < r.firstReturnStrike)) return false;
    return true;
}

namespace detail {
// Match the recorded strokes to physical contacts in packet order. The
// player IDs survive end changes and do not depend on contact position.
// Repeated touches can precede the next stroke or follow a decision.
inline bool racketSidesMatch(const Replay& r, Tick tick, const Events& events, int count) {
    if (r.mode != Mode::Singles || !r.bestOf) return true;
    // Umpire-only awards can be published separately on the strike tick.
    if (!count && tick == r.end && (r.reason == Reason::Interruption ||
        r.reason == Reason::Unready || r.reason == Reason::Expedite)) return true;

    const auto server = r.before.server;
    const auto receiver = other(server);
    int cursor = 0;
    auto take = [&](Player actor, bool allowRepeat = true) {
        while (cursor < count) {
            const auto& event = events.items[cursor++];
            if (event.kind == Kind::floor) return false;
            if (event.kind != Kind::paddle) continue;
            if (event.side == int(actor)) return true;
            if (!allowRepeat) return false;
        }
        return false;
    };
    if (r.serviceStrike == tick && !take(server, false)) return false;
    if (r.firstReturnStrike == tick && !take(receiver)) return false;
    if (r.strokes > 2 && r.lastStrike == tick) {
        // If the first and last returns share this tick, so must every
        // intervening stroke. Otherwise only the final actor is known.
        const auto first = r.firstReturnStrike == tick ? 2u : r.strokes - 1;
        for (auto i = first; i < r.strokes; ++i)
            if (!take(i % 2 ? receiver : server)) return false;
    }

    // An obstruction isn't a stroke. A net service can also end on a
    // receiver obstruction instead of a second bounce.
    if (tick == r.end && (r.reason == Reason::Obstruction ||
            (r.reason == Reason::NetServe && !r.receiverBounce))) {
        for (int i = cursor; i < count; ++i)
            if (events.items[i].kind == Kind::paddle) return take(r.strokes % 2 ? receiver : server);
    }
    return true;
}
} // namespace detail

// An input-only replay cannot reproduce an external umpire instruction.
// Verify the committed decision against the exact replay frame before
// using it as a highlight. The v1 bridge does not serialize the reason,
// so this verifies observable results, not historical provenance.
inline bool rulingMatches(const Replay& r, const Snapshot& state, const Events& events) {
    if (!completed(r) || r.mode != Mode::Singles || r.end != state.tick ||
        !valid(r.after.server) || state.server != static_cast<int>(r.after.server) ||
        state.score[0] != static_cast<int>(r.after.points.a) ||
        state.score[1] != static_cast<int>(r.after.points.b) ||
        state.games[0] != static_cast<int>(r.after.games.a) ||
        state.games[1] != static_cast<int>(r.after.games.b) ||
        events.count <= 0 || events.count > static_cast<int>(std::size(events.items))) return false;
    const bool point = r.call == Call::Point;
    if (!point && r.call != Call::Let && r.call != Call::Warning) return false;
    if ((r.matchWon && !r.gameWon) || (r.gameWon && !point)) return false;
    const auto phase = r.matchWon ? tt::Phase::match : r.gameWon ? tt::Phase::game : tt::Phase::point;
    if (state.phase != phase) return false;
    const int actor = static_cast<int>(point ? r.winner : r.after.server);
    const Kind calls[] = {point ? Kind::point : Kind::let, Kind::game, Kind::match};
    const int first = events.count - (1 + r.gameWon + r.matchWon);
    const auto& p = state.ball.position;
    if (first < 0 || !std::isfinite(p.x) || !std::isfinite(p.y) || !std::isfinite(p.z))
        return false;
    for (int i = 0; i < events.count; ++i) {
        const auto& e = events.items[i];
        if (e.tick != state.tick) return false;
        if (i < first) {
            if (!detail::rawContact(e, state.tick)) return false;
        } else {
            // publish() stamps every award with the same final ball centre.
            if (e.kind != calls[i-first] || e.side != actor || e.speed != 0 ||
                e.position.x != p.x || e.position.y != p.y || e.position.z != p.z)
                return false;
        }
    }
    return detail::racketSidesMatch(r, state.tick, events, first);
}

// Match the scoreboard on the exact frame being reviewed. The stroke
// which ends an attempt can already show the award and next server.
inline bool rallyFrameMatches(const Replay& r, const Snapshot& state, const Events& events) {
    if (state.tick == r.end) return rulingMatches(r, state, events);
    // Before the decision only physical contacts can belong to this
    // rally. A stale award in the same batch invalidates the sample.
    if (events.count < 0 || events.count > static_cast<int>(std::size(events.items))) return false;
    for (int i = 0; i < events.count; ++i)
        if (!detail::rawContact(events.items[i], state.tick)) return false;
    const auto& score = r.before;
    return state.tick >= r.begin && state.tick < r.end && state.phase == tt::Phase::rally &&
           valid(score.server) && state.server == static_cast<int>(score.server) &&
           state.score[0] == static_cast<int>(score.points.a) &&
           state.score[1] == static_cast<int>(score.points.b) &&
           state.games[0] == static_cast<int>(score.games.a) &&
           state.games[1] == static_cast<int>(score.games.b) &&
           detail::racketSidesMatch(r, state.tick, events, events.count);
}

// The engine owns the seekable frame range. This selector never generates
// frames or seeks beyond that range. All tick bounds are inclusive.
struct Clip {
    Tick first;
    Tick last;
    Tick decision;
    bool missingStart;
    Tick attempt;
    std::uint32_t seed;
    Player winner;
    Reason reason;
    Mode mode;
    Tick release;
    unsigned bestOf;
    Player firstServer;
    Score opening;

    bool belongsTo(const Replay& r) const {
        return completed(r) && decision == r.end && contains(decision) &&
               attempt == r.id && seed == r.seed && winner == r.winner &&
               reason == r.reason && mode == r.mode && release == r.begin && bestOf == r.bestOf &&
               firstServer == r.firstServer &&
               opening.game == r.before.game && opening.server == r.before.server &&
               opening.nearEnd == r.before.nearEnd && opening.expedite == r.before.expedite &&
               opening.points.a == r.before.points.a && opening.points.b == r.before.points.b &&
               opening.games.a == r.before.games.a && opening.games.b == r.before.games.b;
    }

    constexpr bool contains(Tick tick) const { return first <= tick && tick <= last; }
    constexpr bool contains(const std::optional<Tick>& tick) const {
        return tick.has_value() && contains(*tick);
    }
};

inline std::optional<Clip> clip(const Replay& rally, Tick oldest, Tick newest,
                                Tick lead = 0, Tick tail = 0) {
    if (!completed(rally) || rally.end < oldest || rally.end > newest)
        return std::nullopt;
    const auto start = rally.begin - std::min(lead, rally.begin);
    const auto end = rally.end + std::min(tail, newest - rally.end);
    return Clip{std::max(start, oldest), end, rally.end, rally.begin < oldest,
                rally.id, rally.seed, rally.winner, rally.reason, rally.mode,
                rally.begin, rally.bestOf, rally.firstServer, rally.before};
}

// Two valid rulings can still represent incompatible branches after
// restoring a checkpoint. Check the scoreboard on both sides of the gap.
inline bool follows(const Replay& previous, const Replay& next) {
    if (previous.seed != next.seed || previous.mode != next.mode ||
        previous.bestOf != next.bestOf || previous.firstServer != next.firstServer ||
        previous.id + 1 != next.id ||
        previous.end >= next.begin || previous.matchWon) return false;
    if (previous.mode != Mode::Singles) return true;
    const auto& a = previous.after;
    const auto& b = next.before;
    if (a.games.a != b.games.a || a.games.b != b.games.b ||
        (a.expedite && !b.expedite)) return false;
    if (previous.gameWon)
        return b.game == a.game + 1 && !b.points.total() && b.nearEnd == other(a.nearEnd) &&
               (!valid(next.firstServer) || b.server == gameOpener(next.firstServer, b.game));
    if (a.game != b.game || a.points.a != b.points.a || a.points.b != b.points.b ||
        a.nearEnd != b.nearEnd) return false;
    // Expedite may be requested between rallies. The previous
    // receiver serves first, even after a service let.
    if (!a.expedite && b.expedite)
        return a.points.total() < 18 && b.server == other(previous.before.server);
    return b.server == a.server;
}

// Give editors context around a point without re-announcing a neighbouring
// decision. Pass the immediate neighbours when available. With no previous
// or next record the history window supplies the corresponding bound.
inline std::optional<Clip> isolatedClip(const Replay& rally, Tick oldest, Tick newest,
                                        Tick lead, Tick tail, const Replay* previous,
                                        const Replay* next) {
    if (previous) {
        if (!completed(*previous) || !follows(*previous, rally)) return std::nullopt;
        oldest = std::max(oldest, previous->end + 1);
    }
    if (next) {
        if (!completed(*next) || !follows(rally, *next)) return std::nullopt;
        newest = std::min(newest, next->begin - 1);
    }
    return clip(rally, oldest, newest, lead, tail);
}

// Fit one scoring sequence into an inclusive frame budget. Preserve the
// decision first, then the approach to the last stroke when retained, then
// as much aftermath as fits. A missed toss has no artificial stroke marker.
inline std::optional<Clip> finishClip(const Replay& rally, Clip source,
                                      Tick frames, Tick approach = tt::Hz / 4) {
    if (!frames || !source.belongsTo(rally))
        return std::nullopt;
    const Tick anchor = rally.lastStrike.value_or(rally.begin);
    const Tick requested = anchor - std::min(anchor, approach);
    const Tick earliest = rally.end - std::min(rally.end, frames - 1);
    source.first = std::max({source.first, requested, earliest});
    source.last = source.first + std::min(source.last - source.first, frames - 1);
    source.missingStart = source.first > rally.begin;
    return source;
}

struct ContactMarker {
    Tick tick;
    Kind kind;
};

// Choose an observed contact inside a nonempty camera interval. When the
// blade frame has expired, a net deflection or bounce may still be in range.
// No marker means the presentation should skip this contact edit.
inline std::optional<ContactMarker> focus(const Replay& rally, const Clip& cut) {
    if (cut.first >= cut.last || !cut.belongsTo(rally))
        return std::nullopt;
    // For a disputed service the net contact explains the call even
    // when the earlier strike still lies inside the highlight.
    if ((rally.reason == Reason::NetServe || rally.reason == Reason::BadServe) &&
        cut.contains(rally.lastNet)) return ContactMarker{*rally.lastNet, Kind::net};
    if (cut.contains(rally.lastStrike)) return ContactMarker{*rally.lastStrike, Kind::paddle};
    if (cut.contains(rally.lastNet)) return ContactMarker{*rally.lastNet, Kind::net};
    if (cut.contains(rally.lastBounce)) return ContactMarker{*rally.lastBounce, Kind::table};
    return std::nullopt;
}

// Optional broadcast-side index. The authoritative simulation need not copy
// it every tick. Record completed attempts only, including lets and warnings.
template<std::size_t Capacity>
class RecentRallies {
    static_assert(Capacity > 0, "reserve space for at least one rally");
    std::array<Replay, Capacity> records_{};
    std::size_t size_ = 0, next_ = 0;
    Tick earliest_ = 0;
public:
    std::size_t size() const { return size_; }
    void clear() { size_ = next_ = 0; }

    // Age zero is newest. Returned pointers expire on the next mutation.
    const Replay* at(std::size_t age) const {
        if (age >= size_) return nullptr;
        return &records_[(next_ + Capacity - 1 - age) % Capacity];
    }

    bool record(const Replay& r) {
        if (!completed(r)) return false;
        if (const auto* last = at(0); last && !follows(*last, r)) return false;
        // Retain the last evicted decision as a cut boundary even when its
        // metadata has fallen out of the ring. A cold start mid-match has
        // no trustworthy lead-in before the first observed service.
        if (!size_) earliest_ = r.id == 1 ? 0 : r.begin;
        else if (size_ == Capacity) earliest_ = records_[next_].end + 1;
        records_[next_] = r;
        next_ = (next_ + 1) % Capacity;
        if (size_ < Capacity) ++size_;
        return true;
    }

    // Remove decisions made after a restored engine checkpoint. A subsequent
    // alternative outcome may legitimately reuse the abandoned attempt ID.
    void rewind(Tick restored) {
        while (size_ && at(0)->end > restored) {
            next_ = (next_ + Capacity - 1) % Capacity;
            --size_;
        }
    }

    // Prefer this path when the match can be interrupted externally.
    // read must sample the decision tick exactly, with no interpolation.
    // No seek is performed when the clip is already known to be expired.
    template<class Read>
    std::optional<Clip> selectVerified(std::size_t age, Tick oldest, Tick newest,
                                       Read read, Tick lead = 0, Tick tail = 0) const {
        auto cut = select(age, oldest, newest, lead, tail);
        if (!cut || cut->decision > UINT32_MAX) return std::nullopt;
        Snapshot state{};
        Events events{};
        if (!read(static_cast<std::uint32_t>(cut->decision), state, events)) return std::nullopt;
        const auto* entry = at(age);
        if (!entry || !cut->belongsTo(*entry) || !rulingMatches(*entry, state, events))
            return std::nullopt;
        return cut;
    }

    std::optional<Clip> select(std::size_t age, Tick oldest, Tick newest,
                               Tick lead = 0, Tick tail = 0) const {
        const auto* entry = at(age);
        if (!entry) return std::nullopt;
        return isolatedClip(*entry, std::max(oldest, earliest_), newest, lead, tail,
                            at(age + 1), age ? at(age - 1) : nullptr);
    }
};

} // namespace tt::match
