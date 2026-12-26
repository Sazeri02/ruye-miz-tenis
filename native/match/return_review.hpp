#pragma once

#include "match/report.hpp"
#include "match/review.hpp"
#include <cmath>

namespace tt::match {

// Frame measurements for a failed first return. The ball velocity is an
// end-of-tick measurement, not an instantaneous post-impact velocity.
// A raw net event in the same tick *after* the deciding bounce is not
// a live net contact. Only the committed replay can establish that.
struct FailedReturn {
    Tick bounceToStrike, strikeToDecision;
    double hitHeightMm, outgoingY;
    bool liveNet, ownHalf, netAfterBounce;
};

template<class Read>
std::optional<FailedReturn> failedReturnEvidence(const Replay& r, Tick oldest, Tick newest, Read read) {
    if (!completed(r) || opening(r) != Opening::Failed || !valid(r.before.server) ||
        r.winner != r.before.server || !r.lastStrike || *r.lastStrike < *r.receiverBounce ||
        oldest > *r.lastStrike || newest < r.end || r.end > UINT32_MAX) return std::nullopt;
    Snapshot state{};
    Events events{};
    if (!read(r.end, state, events) || !rulingMatches(r, state, events)) return std::nullopt;
    const bool ownHalf = r.lastBounce == r.end && *r.receiverBounce < r.end;
    const bool liveNet = r.lastNet && *r.lastNet >= *r.lastStrike;
    bool bounce = false, lateNet = false;
    for (int i = 0; i < events.count; ++i) {
        const auto& e = events.items[i];
        if (e.kind == Kind::table && e.position.y > .76) bounce = true;
        if (bounce && e.kind == Kind::net) lateNet = true;
    }
    if (ownHalf && !bounce) return std::nullopt;
    if (!read(*r.lastStrike, state, events) || state.tick != *r.lastStrike ||
        events.count < 0 || events.count > static_cast<int>(std::size(events.items)) ||
        !rallyFrameMatches(r, state, events) || !std::isfinite(state.ball.velocity.y)) return std::nullopt;
    const int receiver = static_cast<int>(other(r.before.server));
    for (int i = 0; i < events.count; ++i) {
        const auto& e = events.items[i];
        if (e.kind != Kind::paddle || e.side != receiver || e.tick != *r.lastStrike) continue;
        const double height = 1000 * (e.position.y - .76);
        if (!std::isfinite(height)) return std::nullopt;
        return FailedReturn{*r.lastStrike - *r.receiverBounce, r.end - *r.lastStrike,
                            height, state.ball.velocity.y, liveNet, ownHalf, ownHalf && lateNet};
    }
    return std::nullopt;
}

} // namespace tt::match
