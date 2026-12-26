#pragma once

#include "engine/engine.hpp"

namespace tt::engine {

// Read-only, fixed-capacity instant replay. Retain one extra stride of
// inputs so even the oldest advertised sample has a preceding keyframe.
// Including the target tick in resimulation reproduces its event list.
template<unsigned Window = Hz * 8, unsigned Stride = Hz / 8>
class Replay {
    static_assert(Window > 0 && Stride > 0 && Window % Stride == 0);
    struct Keyframe {
        Snapshot state{};
        Components components{};
    };
    History<Keyframe, Window / Stride + 2> frames_;
    History<InputCommand, Window + Stride> inputs_;
    std::uint32_t head_{};
    bool ready_{};

    // Keep a shadow world for sequential playback. Neither this cursor
    // nor its events alias any live state. Random seeks rebase it.
    Keyframe cursor_{};
    Snapshot previous_{};
    Events emitted_{};
    bool positioned_{};

public:
    void reset(const Snapshot& initial, const Components& components) noexcept {
        positioned_ = false;
        frames_.clear();
        inputs_.clear();
        head_ = initial.tick;
        ready_ = initial.tick == 0 && frames_.append(0, {initial, components});
    }

    // The only writer is the live engine after committing a successful tick.
    bool record(const InputCommand& input, const Snapshot& state,
                const Components& components) noexcept {
        if (!ready_ || state.tick <= head_ || state.tick - head_ != 1) return false;
        if (!inputs_.append(state.tick, sanitize(input))) return false;
        if (state.tick % Stride == 0 &&
            !frames_.append(state.tick / Stride, {state, components})) return false;
        head_ = state.tick;
        return true;
    }

    [[nodiscard]] std::uint32_t oldest() const noexcept {
        return head_ > Window ? head_ - Window : 0;
    }

    // Alpha 1 selects the exact tick. Interpolation uses the immediately
    // preceding tick. Output objects are untouched if history is missing.
    bool read(std::uint32_t target, double alpha, Snapshot& out, Events& events) noexcept {
        if (!ready_ || target < oldest() || target > head_ || !(alpha >= 0 && alpha <= 1))
            return false;
        const auto base = target ? (target - 1) / Stride : 0;
        if (!positioned_ || cursor_.state.tick > target || cursor_.state.tick < base*Stride) {
            const auto* frame = frames_.find(base);
            if (!frame) return false;
            cursor_ = *frame;
            previous_ = cursor_.state;
            emitted_.count = 0;
        }
        positioned_ = false;
        while (cursor_.state.tick < target) {
            const auto* input = inputs_.find(cursor_.state.tick + 1);
            previous_ = cursor_.state;
            if (!input || !tick(cursor_.state, cursor_.components, *input, emitted_)) return false;
        }
        positioned_ = true;
        out = interpolate(previous_, cursor_.state, alpha);
        events = emitted_;
        return true;
    }
};

// Review the current bridge game without publishing events into live play.
bool review(std::uint32_t tick, double alpha, Snapshot&, Events&) noexcept;

} // namespace tt::engine
