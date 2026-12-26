// Check single-event receiving ticks against native state and the swept blade.
#include "engine/engine.hpp"
#include "ball/solver.hpp"
#include "paddle/paddle.hpp"
#include <cmath>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

using namespace tt;

bool near(Vec3 a, Vec3 b) {
    return std::hypot(a.x-b.x, a.y-b.y, a.z-b.z) <= 1e-8;
}

bool near(const BallState& a, const BallState& b) {
    return near(a.position, b.position) && near(a.velocity, b.velocity) && near(a.spin, b.spin);
}

std::istream& operator>>(std::istream& in, Vec3& v) {
    return in >> v.x >> v.y >> v.z;
}

int main() {
    static_assert(engine::Features == 31, "Requires all gameplay adapters");
    std::cout << std::setprecision(12)
              << "id,tick,point_y,centre_y,offset_ms,normal_deg,blade_vy,blade_vz,"
                 "slip_y,face_weight,swing_tick,power,spin\n";
    std::string line;
    int last = -1;
    while (std::getline(std::cin, line)) {
        int id;
        unsigned seed, tick;
        InputCommand serve{};
        serve.serve = true;
        Vec3 point{};
        BallState expected{};
        std::istringstream in(line);
        std::string extra;
        if (!(in >> id >> seed >> serve.aimX >> serve.aimZ >> serve.power >> serve.spin >>
              tick >> point >> expected.position >> expected.velocity >> expected.spin) ||
            in >> extra || id <= last || tick <= 29 || tick > 1200 || seed % 2) return 2;
        last = id;
        engine::Components c;
        Snapshot s{}, before{};
        Events events{};
        unsigned swingTick = 0;
        InputCommand command{};
        engine::initialize(s, c, seed);
        while (s.tick < tick) {
            before = s;
            if (!engine::tick(s, c, s.tick == 28 ? serve : InputCommand{}, events)) return 3;
            if (c.command[1].swing) {
                swingTick = s.tick;
                command = c.command[1];
            }
        }
        if (events.count != 1 || events.items[0].kind != Kind::paddle ||
            events.items[0].side != 1 || !near(events.items[0].position, point) ||
            !near(s.ball, expected)) return 4;
        auto free = before.ball;
        const auto surfaces = ball::advance(free);
        if (surfaces.exhausted) return 5;
        if (surfaces.count) free = ball::flight(before.ball, Dt);
        const auto hit = paddle::sweepFlight(before.ball, free, before.players[1], s.players[1]);
        if (!hit.hit || !near(hit.point, point)) return 6;
        const auto& centre = hit.outgoing.position;
        if (std::abs(std::hypot(centre.x-point.x, centre.y-point.y, centre.z-point.z)
                     - ball::radius) > 1e-8) return 7;
        using namespace tt::ball;
        const auto incoming = flight(before.ball, hit.time);
        const auto n = hit.normal;
        const auto u = incoming.velocity + cross(incoming.spin, n * -radius)
                       - hit.surfaceVelocity;
        const auto slip = u - n * dot(u, n);
        const auto elevation = std::atan2(n.y, std::hypot(n.x, n.z)) * (180 / std::acos(-1.0));
        std::cout << id << ',' << tick << ',' << hit.point.y << ',' << centre.y
                  << ',' << 1000 * hit.time << ',' << elevation << ',' << hit.surfaceVelocity.y
                  << ',' << hit.surfaceVelocity.z << ',' << slip.y << ',' << hit.faceWeight
                  << ',' << swingTick << ',' << command.power << ',' << command.spin << '\n';
    }
    return !std::cin.eof() || last < 0;
}
