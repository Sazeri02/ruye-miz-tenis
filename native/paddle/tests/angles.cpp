#include "paddle/src/rotation_math.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt::paddle::detail;
    double maxSin = 0, maxCos = 0, maxArc = 0;
    constexpr int samples = 1000000;
    for (int i=0; i<=samples; ++i) {
        const double t = pi*(2.*i/samples-1);
        const auto p = sinCos(t);
        maxSin = std::max(maxSin,std::abs(std::sin(t)-p.sin));
        maxCos = std::max(maxCos,std::abs(std::cos(t)-p.cos));
        const double y = std::abs(std::sin(t)), x = std::abs(std::cos(t));
        maxArc = std::max(maxArc,std::abs(std::atan2(y,x)-arcTangent(y,x)));
    }
    std::printf("angle errors: sin %.3g cos %.3g atan2 %.3g\n",maxSin,maxCos,maxArc);
    return maxSin>1e-15 || maxCos>1e-15 || maxArc>1e-15;
}
