#pragma once

#include <algorithm>
#include <cmath>

// Only for SI contact geometry and shortest-arc interpolation. All targets
// must build with -ffp-contract=off to preserve the same evaluation order.
namespace tt::paddle::detail {
inline double norm2(double x, double y) {
    return std::sqrt(x*x+y*y);
}
inline constexpr double pi = 3.14159265358979323846;
// Nonnegative arguments with at least one nonzero component. Fold the
// quadrant into [0,pi/4], then reduce about pi/4 until |w| <= tan(pi/8).
inline double arcTangent(double y, double x) {
    const bool flip=y>x;
    const double ratio=flip ? x/y : y/x;
    const bool reduce = ratio>0.41421356237309505;
    const double w=reduce ? (ratio-1)/(ratio+1) : ratio;
    const double w2=w*w;
    double term=1.0/45;
    for (int i=43; i>=1; i-=2) term=1.0/i-w2*term;
    const double result = w*term+(reduce ? pi/4 : 0);
    return flip ? pi/2-result : result;
}
} // namespace tt::paddle::detail
