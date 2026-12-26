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

public:
    void reset(const Snapshot& initial, const Components& components) noexcept {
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
    bool read(std::uint32_t target, double alpha, Snapshot& out, Events& events) const noexcept {
        if (!ready_ || target < oldest() || target > head_ || !(alpha >= 0 && alpha <= 1))
            return false;
        const auto* frame = frames_.find(target ? (target - 1) / Stride : 0);
        if (!frame) return false;
        auto shadow = *frame;
        auto previous = shadow.state;
        Events emitted{};
        while (shadow.state.tick < target) {
            const auto* input = inputs_.find(shadow.state.tick + 1);
            previous = shadow.state;
            if (!input || !tick(shadow.state, shadow.components, *input, emitted)) return false;
        }
        out = interpolate(previous, shadow.state, alpha);
        events = emitted;
        return true;
    }
};

// Review the current bridge game without publishing events into live play.
bool review(std::uint32_t tick, double alpha, Snapshot&, Events&) noexcept;

} // namespace tt::engine
