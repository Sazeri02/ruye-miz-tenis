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
// Only |x| <= pi is needed for a shortest rotation arc. Reflect into
// [0,pi/4] before evaluating the sine and cosine series.
struct SinCos { double sin, cos; };
inline SinCos sinCos(double x) {
    double t = std::abs(x);
    const bool opposite=t>pi/2;
    if(opposite) t=pi-t;
    const bool reverse=t>pi/4;
    if(reverse) t=pi/2-t;
    const double t2=t*t;
    double sn=1, cs=1;
    for(int i=16; i>=2; i-=2) {
        sn=1-t2*sn/(i*(i+1));
        cs=1-t2*cs/(i*(i-1));
    }
    sn*=t;
    if(reverse) std::swap(sn,cs);
    return {x<0?-sn:sn,opposite?-cs:cs};
}
} // namespace tt::paddle::detail
