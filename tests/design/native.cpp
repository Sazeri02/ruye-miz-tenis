// Optional cross-department calibration. Requires integrated native modules.
#include "contracts/studio.hpp"
#include <cstdio>
#include <cstdlib>

int main(int argc, char** argv) {
    using namespace tt;
    const char* names[] = {"paddle","table","net","floor","serve","point","let","game","match"};
    const double serviceAim = argc > 1 ? std::atof(argv[1]) : 0;
    for (int aim = -4; aim <= 4; ++aim)
    for (int spin = -2; spin <= 2; ++spin)
    for (int power = 0; power <= 10; ++power)
    for (int swing = 378; swing <= 414; swing += 3) {
        Snapshot snapshot;
        Events events;
        engine::reset(snapshot, 0);
        std::printf("R %d %d %d %d\n", aim, spin, power, swing);
        for (unsigned tick = 1; tick <= 800; ++tick) {
            InputCommand cmd{};
            cmd.serve = tick == 1;
            cmd.swing = tick == static_cast<unsigned>(swing);
            cmd.power = cmd.swing ? power / 10. : .55;
            cmd.spin = cmd.swing ? spin / 2. : 0;
            cmd.aimX = cmd.swing ? aim / 4. : serviceAim;
            engine::step(snapshot, cmd, events);
            if (snapshot.tick != tick) return 2;
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                std::printf("%u %s %d %.7f %.7f %.7f %.7f\n", e.tick, names[int(e.kind)], e.side,
                            e.position.x, e.position.y, e.position.z, e.speed);
            }
            if (snapshot.phase == Phase::point) break;
        }
    }
}
