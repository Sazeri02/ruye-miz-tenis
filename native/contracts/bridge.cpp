#include "contracts/studio.hpp"

extern "C" int tt_hz() { return tt::Hz; }

#ifndef __EMSCRIPTEN__
int main() { return tt_hz() == 240 ? 0 : 1; }
#endif
