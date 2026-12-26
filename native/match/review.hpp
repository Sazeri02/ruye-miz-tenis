#pragma once

#include "match/match.hpp"
#include <algorithm>
#include <optional>

namespace tt::match {

// The engine owns the seekable frame range. This selector never generates
// frames or seeks beyond that range. All tick bounds are inclusive.
struct Clip {
    Tick first;
    Tick last;
    Tick decision;
    bool missingStart;

    constexpr bool contains(Tick tick) const { return first <= tick && tick <= last; }
    constexpr bool contains(const std::optional<Tick>& tick) const {
        return tick.has_value() && contains(*tick);
    }
};

inline std::optional<Clip> clip(const Replay& rally, Tick oldest, Tick newest,
                                Tick lead = 0, Tick tail = 0) {
    if (!rally.id || rally.begin > rally.end || rally.end < oldest || rally.end > newest)
        return std::nullopt;
    if (rally.call != Call::Point && rally.call != Call::Let &&
        rally.call != Call::Warning && rally.call != Call::Drill)
        return std::nullopt;
    const auto start = rally.begin - std::min(lead, rally.begin);
    const auto end = rally.end + std::min(tail, newest - rally.end);
    return Clip{std::max(start, oldest), end, rally.end, rally.begin < oldest};
}

// Give editors context around a point without re-announcing a neighbouring
// decision. Pass the immediate neighbours when available. With no previous
// or next record the history window supplies the corresponding bound.
inline std::optional<Clip> isolatedClip(const Replay& rally, Tick oldest, Tick newest,
                                        Tick lead, Tick tail, const Replay* previous,
                                        const Replay* next) {
    if (previous) {
        if (!previous->id || previous->id >= rally.id || previous->end >= rally.begin)
            return std::nullopt;
        oldest = std::max(oldest, previous->end + 1);
    }
    if (next) {
        if (next->id <= rally.id || next->begin <= rally.end)
            return std::nullopt;
        newest = std::min(newest, next->begin - 1);
    }
    return clip(rally, oldest, newest, lead, tail);
}

} // namespace tt::match
