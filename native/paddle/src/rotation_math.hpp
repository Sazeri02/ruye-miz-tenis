#pragma once

#include <algorithm>
#include <cmath>

// Only for SI contact geometry and shortest-arc interpolation. All targets
// must build with -ffp-contract=off to preserve the same evaluation order.
namespace tt::paddle::detail {
inline double norm2(double x, double y) {
    return std::sqrt(x*x+y*y);
}
// Advance coefficients at compile time. Disable contraction to preserve
// the same IEEE double operation order for native and WebAssembly builds.
template<int N> inline double atanSeries(double r2) {
    if constexpr (N==45) return 1.0/N;
    else return 1.0/N - r2*atanSeries<N+2>(r2);
}

template<int N> inline double circleSeries(double r2) {
    if constexpr (N>=18) return 1.0;
    else return 1.0 - r2*(1.0/(N*(N+1)))*circleSeries<N+2>(r2);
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
    const double term=atanSeries<1>(w2);
    const double result = w*term+(reduce ? pi/4 : 0);
    return flip ? pi/2-result : result;
}
// Only |x| <= pi is needed for a shortest rotation arc. Reflect into
// [0,pi/4] before evaluating the sine and cosine series.
struct SinCos { double sin, cos; };
inline SinCos sinCos(double x) {
    double t = std::abs(x);
    const bool opposite=t>pi/2;
    if (opposite) t=pi-t;
    const bool reverse=t>pi/4;
    if (reverse) t=pi/2-t;
    const double t2=t*t;
    double sn=t*circleSeries<2>(t2), cs=circleSeries<1>(t2);
    if (reverse) std::swap(sn,cs);
    return {x<0 ? -sn : sn, opposite ? -cs : cs};
}
} // namespace tt::paddle::detail
