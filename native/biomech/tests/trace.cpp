#include "biomech/locomotion.hpp"

#include <cstdio>
#include <cstdlib>

// Generate ground truth directly from the native controller. Send the exact
// same commands over the production packet bridge in release.mjs.
int main(int argc, char** argv) {
  if (argc != 5) return 2;
  tt::PlayerState p{{std::strtod(argv[1], nullptr), 0, std::strtod(argv[2], nullptr)}};
  const double direction = std::strtod(argv[3], nullptr);
  const double grip = std::strtod(argv[4], nullptr);
  tt::biomech::Motion m{};
  tt::InputCommand input{};
  unsigned seed = 71;
  auto axis = [&]() {
    seed = seed * 1664525u + 1013904223u;
    return int(seed >> 24) / 128. - 1.;
  };
  for (int i = 0; i < 15 * tt::Hz; ++i) {
    if (i % 89 == 0) {
      input.moveX = direction * axis();
      input.moveZ = axis();
    }
    if (i < 120) input = {direction};
    else if (i < 240) input = {};
    input.swing = i % 197 == 84;
    // Finish with two assisted approaches from the existing live state.
    // Pass actual controls through the same ABI used by the browser.
    if (i >= 2520) {
      const double x = i < 3060 ? direction : -direction;
      input = tt::biomech::track(m, p, 0, {x * 1.0025, 0, .65});
    }
    // The ready stance carries its blade with the feet. The player
    // remains on the same side of the table in both drive directions.
    p.paddle.x = p.position.x + grip;
    tt::biomech::step(m, p, 0, input);
    std::printf("%.17g %.17g %d %.17g %.17g\n", input.moveX, input.moveZ,
                int(input.swing), p.position.x, p.position.z);
  }
}
