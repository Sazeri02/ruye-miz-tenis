#pragma once

#include "ball/calibration/series.hpp"

// Hypothetical centred returns. The same observations admit multiple
// flight speeds and contact depths. See the department note for the grid.
namespace returns {
using tt::ball::calibration::Stroke;

struct Example {
    double depth;
    std::array<Stroke,3> strokes;
};

inline constexpr Example examples[]{
    {1.60, {{{{0,2,-6},{-200,0,0},-1.60},
             {{0,1.25,9},{500,0,0},1.60},
             {{0,2.75,-8},{-700,0,0},-1.60}}}},
    {1.80, {{{{0,2.5,-7},{-200,0,0},-1.80},
             {{0,2,11},{400,0,0},1.80},
             {{0,2.25,-10},{-200,0,0},-1.80}}}},
    {2.00, {{{{0,3,-8},{-200,0,0},-2.00},
             {{0,1.75,12},{600,0,0},2.00},
             {{0,1.75,-11},{-400,0,0},-2.00}}}}
};
} // namespace returns
