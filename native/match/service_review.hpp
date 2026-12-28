#pragma once

#include "match/review.hpp"
#include "match/studio.hpp"
#include <cmath>

namespace tt::match {

// Independent evidence for a service challenge. Samples are the recorded
// end-of-tick ball centres. The strike tick already includes the blade
// impulse, so it can identify contact but cannot measure the incoming ball.
struct ServiceEvidence {
    Tick release, sampledPeak, contact;
    double sampledRiseMm;
    double lastIncomingY;
    double minEndClearanceMm, minHeightClearanceMm;
    TossReview ruling;
};

// read(Tick, Snapshot&, Events&) must seek the exact tick, without
// interpolation. Require a complete, identifiable service, not the entire
// rally. An interrupted release without a strike has no service evidence.
template<class Read>
std::optional<ServiceEvidence> serviceEvidence(const Replay& r, Tick oldest, Tick newest,
                                                View view, Read read) {
    if (!completed(r) || !r.serviceStrike || *r.serviceStrike <= r.begin ||
        !valid(r.before.server) || r.begin < oldest || *r.serviceStrike > newest ||
        *r.serviceStrike > UINT32_MAX) return std::nullopt;
    const int server = static_cast<int>(r.before.server);
    const auto near = view == View::FollowA ? Player::A : r.before.nearEnd;
    const int sign = r.before.server == near ? 1 : -1;
    ServiceEvidence result{r.begin, r.begin, *r.serviceStrike, 0, 0, 0, 0,
                           reviewToss(r.strokeToss)};
    double initial = 0, peak = 0;
    for (Tick tick = r.begin; tick <= result.contact; ++tick) {
        Snapshot frame{};
        Events contacts{};
        if (!read(tick, frame, contacts) || frame.tick != tick || !rallyFrameMatches(r, frame, contacts))
            return std::nullopt;
        // The toss must be uninterrupted until the server's blade. A
        // surface reaction after that impact can share the strike tick.
        const bool release = tick == r.begin;
        if (tick == result.contact) {
            if (!contacts.count || contacts.items[0].kind != Kind::paddle ||
                contacts.items[0].side != server) return std::nullopt;
            for (int i = 1; i < contacts.count; ++i)
                if (contacts.items[i].kind == Kind::serve) return std::nullopt;
            break;
        }
        if (release) {
            if (contacts.count != 1 || contacts.items[0].kind != Kind::serve ||
                contacts.items[0].side != server) return std::nullopt;
        } else if (contacts.count) return std::nullopt;
        const auto& p = frame.ball.position;
        const double y = p.y, vy = frame.ball.velocity.y;
        const double end = 1000 * (sign * p.z - 1.39);
        const double height = 1000 * (y - 0.78);
        if (!std::isfinite(end) || !std::isfinite(height) || !std::isfinite(vy))
            return std::nullopt;
        if (release) {
            initial = peak = y;
            result.minEndClearanceMm = end;
            result.minHeightClearanceMm = height;
        }
        if (y > peak) {
            peak = y;
            result.sampledPeak = tick;
        }
        result.lastIncomingY = vy;
        result.minEndClearanceMm = std::min(result.minEndClearanceMm, end);
        result.minHeightClearanceMm = std::min(result.minHeightClearanceMm, height);
    }
    result.sampledRiseMm = 1000 * (peak - initial);
    if (!std::isfinite(result.sampledRiseMm)) return std::nullopt;
    return result;
}

} // namespace tt::match
