#pragma once

#include <cstdint>
#include <limits>

namespace tt::engine {

// The remainder is measured in billionths of a tick. Never round the period
// (e.g. 1/240 s) to a whole number of nanoseconds.
struct ClockState {
    std::uint64_t tick{};
    std::uint32_t phase{};
    bool paused{};
    bool operator==(const ClockState& rhs) const noexcept {
        return tick == rhs.tick && phase == rhs.phase && paused == rhs.paused;
    }
};

struct Advance {
    std::uint32_t steps{};
    std::uint64_t dropped{};
};

template<std::uint32_t Hz, std::uint32_t MaxSteps>
class Clock {
    static constexpr std::uint64_t second = 1'000'000'000;
    static_assert(Hz > 0 && Hz <= second && MaxSteps > 0);
    ClockState state_{};

public:
    static constexpr double step_seconds = 1.0 / Hz;

    [[nodiscard]] ClockState state() const noexcept { return state_; }
    [[nodiscard]] double alpha() const noexcept {
        return static_cast<double>(state_.phase) / second;
    }

    bool restore(ClockState state) noexcept {
        if (state.phase >= second) return false;
        state_ = state;
        return true;
    }

    void pause(bool paused) noexcept { state_.paused = paused; }

    // Callback receives the absolute number of the tick about to complete.
    // It may reject a tick (e.g. missing input), ending this frame's work.
    // Excess time is reported, never represented as skipped simulation IDs.
    template<class Step>
    Advance advance(std::uint64_t elapsed_ns, Step&& step) noexcept {
        if (state_.paused) return {};
        const auto scaled = (elapsed_ns % second) * Hz + state_.phase;
        const auto due = (elapsed_ns / second) * Hz + scaled / second;
        state_.phase = static_cast<std::uint32_t>(scaled % second);
        std::uint32_t completed = 0;
        while (completed < due && completed < MaxSteps &&
               state_.tick != std::numeric_limits<std::uint64_t>::max()) {
            ++state_.tick;
            if (!step(state_.tick, step_seconds)) {
                --state_.tick;
                break;
            }
            ++completed;
        }
        return {completed, due - completed};
    }
};

} // namespace tt::engine
