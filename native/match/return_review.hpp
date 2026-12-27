#pragma once

#include "match/report.hpp"
#include "match/review.hpp"
#include <cmath>

namespace tt::match {

// Frame measurements for a failed first return. The ball velocity is an
// end-of-tick measurement, not an instantaneous post-impact velocity.
// Verify the retained flight in order. Before the receiver strikes, a
// tape touch belongs to the incoming ball. After a wrong-court bounce
// any later contact in that frame belongs to the dead ball.
struct FailedReturn {
    Tick bounceToStrike, strikeToDecision;
    double hitHeightMm, outgoingY;
    bool liveNet, ownHalf, netAfterBounce;
};

template<class Read>
std::optional<FailedReturn> failedReturnEvidence(const Replay& r, Tick oldest, Tick newest,
                                                Read read, View view = View::FollowA) {
    if (!completed(r) || opening(r) != Opening::Failed || !valid(r.before.server) ||
        r.winner != r.before.server || !r.lastStrike || *r.lastStrike < *r.receiverBounce ||
        oldest > *r.lastStrike || newest < r.end || r.end > UINT32_MAX) return std::nullopt;
    const auto receiver = other(r.before.server);
    const auto near = view == View::FollowA ? Player::A : r.before.nearEnd;
    FailedReturn result{};
    result.bounceToStrike = *r.lastStrike - *r.receiverBounce;
    result.strikeToDecision = r.end - *r.lastStrike;
    bool struck = false, dead = false;
    std::optional<Tick> net;
    for (Tick tick = *r.lastStrike; tick <= r.end; ++tick) {
        Snapshot state{};
        Events events{};
        if (!read(tick, state, events) || state.tick != tick ||
            !rallyFrameMatches(r, state, events)) return std::nullopt;
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            if (e.kind == Kind::serve && (tick != r.begin || struck)) return std::nullopt;
            if (!struck) {
                if (e.kind != Kind::paddle || e.side != int(receiver)) continue;
                result.hitHeightMm = 1000 * (e.position.y - .76);
                result.outgoingY = state.ball.velocity.y;
                if (!std::isfinite(result.hitHeightMm) || !std::isfinite(result.outgoingY))
                    return std::nullopt;
                struck = true;
            } else if (dead) {
                if (result.ownHalf && e.kind == Kind::net) result.netAfterBounce = true;
            } else if (e.kind == Kind::net) {
                net = tick;
            } else if (e.kind == Kind::table || e.kind == Kind::floor ||
                       (e.kind == Kind::paddle && e.side != int(receiver))) {
                if (tick != r.end) return std::nullopt;
                dead = true;
                if (e.kind == Kind::table && e.position.y > .76) {
                    if (!placementAt(e.position) || (e.position.z >= 0) != (receiver == near))
                        return std::nullopt;
                    result.ownHalf = true;
                }
            }
        }
        if (!struck) return std::nullopt;
    }
    if (r.lastBounce != (result.ownHalf ? r.end : *r.receiverBounce) ||
        bool(net) != r.firstReturnNet || (net && net != r.lastNet)) return std::nullopt;
    result.liveNet = bool(net);
    return result;
}

} // namespace tt::match
