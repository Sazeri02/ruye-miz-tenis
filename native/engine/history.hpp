#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <type_traits>

namespace tt::engine {

// A value-owned, contiguous suffix of the simulation timeline. No allocation
// or pointer identity participates in replay. Slots live until overwritten.
// Use small entries for long input histories and short windows for snapshots.
template<class Entry, std::size_t Capacity>
class History {
    static_assert(Capacity > 0 && std::is_trivially_copyable_v<Entry>);
    std::array<Entry, Capacity> entries_{};
    std::uint64_t newest_{};
    std::size_t count_{};

public:
    [[nodiscard]] std::size_t size() const noexcept { return count_; }
    void clear() noexcept { count_ = 0; }

    [[nodiscard]] const Entry* find(std::uint64_t tick) const noexcept {
        if (tick > newest_ || newest_ - tick >= count_) return nullptr;
        return &entries_[tick % Capacity];
    }

    bool append(std::uint64_t tick, const Entry& value) noexcept {
        if (count_ && (newest_ == std::numeric_limits<std::uint64_t>::max() ||
                       tick != newest_ + 1)) return false;
        entries_[tick % Capacity] = value;
        newest_ = tick;
        if (count_ < Capacity) ++count_;
        return true;
    }

    // Invalidate the speculative tail before authoritative resimulation.
    bool truncate_after(std::uint64_t tick) noexcept {
        if (!find(tick)) return false;
        count_ -= static_cast<std::size_t>(newest_ - tick);
        newest_ = tick;
        return true;
    }
};

} // namespace tt::engine
