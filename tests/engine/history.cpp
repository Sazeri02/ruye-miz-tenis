#include "../../native/engine/history.hpp"
#include <cassert>
#include <cstdio>

using namespace tt::engine;

int main() {
    History<unsigned, 3> history;
    assert(!history.find(0) && !history.truncate_after(0));
    for (unsigned tick = 0; tick < 10000; ++tick) {
        assert(history.append(tick, tick * 2));
        assert(!history.append(tick, 0));
        assert(!history.append(tick + 2, 0));
        assert(!history.find(tick + 1));
        if (tick >= 3) {
            assert(!history.find(tick - 3));
            assert(!history.truncate_after(tick - 3));
            assert(history.size() == 3);
        }
        for (unsigned back = 0; back < 3 && back <= tick; ++back)
            assert(*history.find(tick - back) == (tick - back) * 2);
    }
    assert(history.truncate_after(9997) && history.size() == 1);
    assert(!history.find(9998) && !history.find(9999));
    assert(history.append(9998, 123) && *history.find(9998) == 123);
    history.clear();
    assert(!history.find(9998) && history.append(UINT64_MAX, 456));
    assert(!history.append(0, 123) && *history.find(UINT64_MAX) == 456);
    std::puts("history: 10,000 appends, overwrite, rewind, branch and overflow passed");
}
