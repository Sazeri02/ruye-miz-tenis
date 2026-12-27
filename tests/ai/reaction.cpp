// Diagnose reaction onset separately from the swing lead. Use the same
// incoming ball for every seed, without feeding the root movement back.
#include "ai/opponent.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <tuple>

using namespace tt;
using namespace tt::ai;

static auto axes(InputCommand c) {
    return std::make_tuple(c.moveX,c.moveZ,c.aimX,c.aimZ,c.power,c.spin,c.swing,c.serve);
}

struct Sample {
    int n{};
    double sum{}, squares{};
    void add(double x) {
        ++n;
        sum += x;
        squares += x*x;
    }
    double mean() const { return sum / n; }
    double deviation() const { return std::sqrt(squares / n - mean()*mean()); }
};

int main() {
    double previousMean = Hz, previousDelay = Hz, previousPower = 1, previousBrush = 1;
    for (int level : {0,1,2}) {
        const auto skill = Skill(level);
        const auto preset = profile(skill);
        Sample onset, power, brush;
        int changed = 0;
        double cross = 0;
        for (unsigned seed = 0; seed < 512; ++seed) {
            Opponent cpu(seed,skill,0), fork = cpu;
            Snapshot s{};
            s.phase = Phase::rally;
            s.players[0].position.z = 1.96;
            int first = -1, swings = 0;
            bool diverged = false;
            for (int tick = 0; tick < 145; ++tick) {
                const double t = tick*Dt, b = std::max(0.,t-.35);
                s.tick = tick;
                s.ball.position = {-.42, b ? .78+b*(2.3-4.905*b) : 1.1+t*(.8-4.905*t),
                                   -1.65+7*t-.56*b};
                // Fork before the first read. An abrupt change in ball
                // and rival position must stay hidden for the full latency.
                constexpr int turn = 26;
                if (tick == turn) fork = cpu;
                auto other = s;
                if (tick >= turn) {
                    other.ball.position.x = .42;
                    other.players[1].position.x = .54;
                }
                const auto cmd = cpu.step(s);
                const auto alt = fork.step(other);
                if (tick < turn + preset.latencyTicks) assert(axes(cmd) == axes(alt));
                else diverged |= axes(cmd) != axes(alt);
                if (first < 0 && cmd.moveX < 0) first = tick;
                if (cmd.swing) {
                    ++swings;
                    // This feed's compact block has no deliberate power
                    // or brush variation. Isolate execution from tactics.
                    if (cpu.stroke() == Stroke::block) {
                        power.add(cmd.power);
                        brush.add(cmd.spin);
                        cross += cmd.power * cmd.spin;
                    }
                }
            }
            assert(swings == 1 && first >= preset.latencyTicks + 2);
            assert(first <= preset.latencyTicks + 2 + preset.decisionSpread);
            changed += diverged;
            onset.add(first);
        }
        assert(changed > 0 && power.n > 100);
        std::printf("L%d onset mean %.2f sd %.2f ticks, %d blocks, power sd %.4f, brush sd %.4f\n",
                    level,onset.mean(),onset.deviation(),power.n,power.deviation(),brush.deviation());
        assert(onset.mean() < previousMean);
        assert(onset.deviation() > .5 && onset.deviation() < previousDelay);
        assert(power.deviation() > .005 && power.deviation() < previousPower);
        assert(brush.deviation() > .005 && brush.deviation() < previousBrush);
        assert(std::abs(power.mean() - .42) < .015 && std::abs(brush.mean() - .25) < .015);
        const double covariance = cross / power.n - power.mean() * brush.mean();
        assert(std::abs(covariance) < .3 * power.deviation() * brush.deviation());
        previousMean = onset.mean();
        previousDelay = onset.deviation();
        previousPower = power.deviation();
        previousBrush = brush.deviation();
    }
}
