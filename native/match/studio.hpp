#pragma once

#include "contracts/studio.hpp"
#include "match/match.hpp"
#include <cmath>

namespace tt::match {

namespace detail {
inline bool rawContact(const StudioEvent& raw, std::uint32_t tick) noexcept {
    return raw.kind >= Kind::paddle && raw.kind <= Kind::serve &&
           raw.tick == tick && raw.side >= 0 && raw.side <= 1 &&
           std::isfinite(raw.speed) && raw.speed >= 0 &&
           std::isfinite(raw.position.x) && std::isfinite(raw.position.y) &&
           std::isfinite(raw.position.z);
}
} // namespace detail

// Players retain their score identity when changing ends.
inline Player occupant(const Match& rules, double z) {
    return z >= 0 ? rules.score().nearEnd : other(rules.score().nearEnd);
}

// V1 follows A at +Z. A fixed court view keeps +Z at the original end.
// A half turn about Y changes the court coordinates but never player IDs.
enum class View { FixedCourt, FollowA };
inline Vec3 courtVector(const Match& rules, Vec3 v, View view) {
    if (view == View::FollowA && rules.score().nearEnd == Player::B)
        return {-v.x, v.y, -v.z};
    return v;
}
inline BallState courtBall(const Match& rules, BallState b, View view) {
    return {courtVector(rules, b.position, view), courtVector(rules, b.velocity, view),
            courtVector(rules, b.spin, view)};
}

// Supply the measured ball centre at a top/rim impact, after transforming
// into fixed court coordinates. Project an overhanging rim hit to the edge.
std::optional<Placement> placementAt(Vec3 centre) noexcept;

// Publish once after every accepted event. Always updates the snapshot. If the
// event buffer lacks room, append nothing and return false. Never replay input.
bool publish(const Match&, const Decision&, Snapshot&, Events&);

enum class Status { Ok, BadContact, MissingToss, InvalidSequence, Overflow, NeedsTrajectory };
struct TickResult {
    Status status;
    Decision last{};
    bool ok() const { return status == Status::Ok; }
};

// Commit an umpire interruption after physics, or an observed unready
// receiver if supplied. On success the caller must cancel its active toss
// and stroke animations. The score, server and unused service turn remain.
TickResult interruptPlay(Match&, Snapshot&, Events&,
                         Player unready = Player::None) noexcept;

// A pre-bounce contact near a boundary needs incoming motion or a
// measured centre above the surface to distinguish obstruction from out.
enum class Flight { Unknown, TowardsSurface, AwayFromSurface, AboveSurface };

// Translate a complete, ordered raw contact buffer into umpire events.
// Transactional: on error rules, snapshot and event buffer are all unchanged.
// Kind::serve is the intentional toss, Kind::paddle the subsequent strike.
// Further touches by the same striker remain in the buffer. A batch of
// only repeats has the same result as an empty batch (Ok, no decision).
TickResult consumeContacts(Match&, Snapshot&, Events&, const Toss* service = nullptr,
                           Flight preBounce = Flight::Unknown,
                           View view = View::FixedCourt) noexcept;

} // namespace tt::match
