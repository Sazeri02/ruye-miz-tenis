#include "ai/opponent.hpp"
#include <cassert>
#include <cstdio>
#include <vector>

using namespace tt;
using namespace tt::ai;

// Independent high-rate feeds with a known contact crossing. Integrate the
// expected flight at 1.2 kHz and give the controller only every fifth position.
static std::vector<Vec3> feed(double speed, double height, double lift, double kick) {
    Vec3 p{0, height, -1.6}, v{.4, lift, speed};
    std::vector<Vec3> samples;
    bool bounced = false;
    for (int i = 0; i < 1500; i++) {
        if (i%5 == 0) samples.push_back({p.x,p.y+.76,p.z});
        double dt = 1./1200;
        double drag = .12*std::sqrt(v.x*v.x+v.y*v.y+v.z*v.z);
        p.x += v.x*dt;
        p.y += v.y*dt;
        p.z += v.z*dt;
        v.x -= v.x*drag*dt;
        v.y -= (9.81+v.y*drag)*dt;
        v.z -= v.z*drag*dt;
        if (p.z < 0 && p.z > -.01 && p.y < .18) return {};
        if (p.y < .02) {
            if (bounced || p.z < 0 || p.z > 1.37) return {};
            bounced = true;
            p.y = .02;
            v.y *= -.88;
            v.z *= kick;
            v.x *= .92;
        }
        if (p.z >= 1.56) {
            if (!bounced || p.y < .11 || p.y > .55) return {};
            return samples;
        }
    }
    return {};
}

int main() {
    for (int skill = 0; skill < 3; ++skill) {
        int n = 0, swings = 0, good = 0;
        double absolute = 0;
        for (double speed : {4.,5.,6.,7.,8.,9.,10.,11.,12.,13.,14.})
        for (double height : {.23,.32,.42,.55})
        for (double lift = -1.; lift <= 2.; lift += .25)
        for (double kick : {.72,.84,.92,1.04,1.14}) {
            auto data = feed(speed,height,lift,kick);
            if (data.empty()) continue;
            Opponent player(7919u * ++n, Skill(skill), 0);
            Snapshot s{};
            s.phase = Phase::rally;
            s.players[0].position.z = 1.95;
            bool struck = false;
            for (auto p : data) {
                s.ball.position = p;
                auto cmd = player.step(s);
                if (cmd.swing) {
                    assert(!struck);
                    struck = true;
                    double error = std::abs((double(data.size()) - 1 - s.tick) * Dt - .078);
                    absolute += error;
                    good += error < .020;
                    ++swings;
                }
                ++s.tick;
            }
        }
        const int minimum[] = {330,440,510};
        assert(n == 665 && swings >= 660 && good >= minimum[skill]);
        std::printf("skill %d: %d/%d swings, %d within 20 ms, mean absolute error %.2f ms\n",
                    skill, swings,n,good,absolute * 1000 / swings);
    }
}
