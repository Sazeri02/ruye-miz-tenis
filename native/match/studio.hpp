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

} // namespace tt::match
