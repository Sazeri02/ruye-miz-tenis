#pragma once

#include <algorithm>
#include <cmath>

// Only for SI contact geometry and shortest-arc interpolation. All targets
// must build with -ffp-contract=off to preserve the same evaluation order.
namespace tt::paddle::detail {
inline double norm2(double x, double y) {
    return std::sqrt(x*x+y*y);
}
} // namespace tt::paddle::detail
