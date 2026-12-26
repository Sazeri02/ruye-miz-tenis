#pragma once

#include "contracts/studio.hpp"
#include "match/match.hpp"

namespace tt::match {

// Players retain their score identity when changing ends.
inline Player occupant(const Match& rules, double z) {
    return z >= 0 ? rules.score().nearEnd : other(rules.score().nearEnd);
}

// Publish once after every accepted event. Always updates the snapshot. If the
// event buffer lacks room, append nothing and return false. Never replay input.
bool publish(const Match&, const Decision&, Snapshot&, Events&);

enum class Status { Ok, BadContact, MissingToss, InvalidSequence, Overflow };
struct TickResult {
    Status status;
    Decision last{};
    bool ok() const { return status == Status::Ok; }
};

// Translate a complete, ordered raw contact buffer into umpire events.
// Transactional: on error rules, snapshot and event buffer are all unchanged.
// Kind::serve is the intentional toss, Kind::paddle the subsequent strike.
TickResult consumeContacts(Match&, Snapshot&, Events&, const Toss* service = nullptr) noexcept;

} // namespace tt::match
