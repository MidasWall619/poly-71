// The joystick: where it stands, how it moves by itself, and what share each of the four sounds gets.
#pragma once
#include "Engine.h"

namespace kg {
inline const char* const kMoves[] = { "stick only", "recorded once", "recorded loop", "back and forth", "circle", "wander" };
struct StickPoint { float t = 0, x = 0, y = 0; };                                  // t: 0..1 through the move
struct Stick {
    bool on = false, melting = false, each = true; float x = 0, y = 0, amount = 1, hz = .25f, hold = 0, shared = 0; int move = 0; const std::vector<StickPoint>* path = nullptr; std::array<bool, 4> there {}; std::array<float, 4> level { 1, 1, 1, 1 };
    // the stick's square plate stands on its tip: each sound is reached by pushing straight towards it
    static void weigh(float x, float y, const std::array<bool, 4>& there, float* w) {
        const float p = std::clamp((x + y + 1) / 2, 0.f, 1.f), q = std::clamp((y - x + 1) / 2, 0.f, 1.f); w[0] = (1 - p) * q; w[1] = p * q; w[2] = p * (1 - q); w[3] = (1 - p) * (1 - q); float sum = 0; for (int k = 0; k < 4; ++k) { w[k] = there[(size_t) k] ? w[k] + 1e-5f : 0; sum += w[k]; } if (sum > 0) for (int k = 0; k < 4; ++k) w[k] /= sum;
    }
    // the same as gains for layered sounds: even loudness on the way, and no sound jumps in when the stick leaves a tip
    static void gains(float x, float y, const std::array<bool, 4>& there, float* g) {
        const float p = std::clamp((x + y + 1) / 2, 0.f, 1.f) * kPi / 2, q = std::clamp((y - x + 1) / 2, 0.f, 1.f) * kPi / 2, a = std::cos(p), b = std::sin(p), c = std::cos(q), d = std::sin(q); g[0] = a * d; g[1] = b * d; g[2] = b * c; g[3] = a * c;
        float sum = 0; for (int k = 0; k < 4; ++k) { g[k] = there[(size_t) k] ? std::max(0.f, g[k]) + 1e-4f : 0; sum += g[k] * g[k]; } if (sum > 0) for (int k = 0; k < 4; ++k) g[k] /= std::sqrt(sum);
    }
    static StickPoint on_(const std::vector<StickPoint>& p, float t) { if (p.empty()) return {}; if (t <= p.front().t) return p.front(); if (t >= p.back().t) return p.back(); size_t lo = 0, hi = p.size() - 1; while (hi - lo > 1) { const size_t m = (lo + hi) / 2; (p[m].t <= t ? lo : hi) = m; } const auto &a = p[lo], &b = p[hi]; const float d = b.t - a.t, f = d > 1e-9f ? (t - a.t) / d : 1; return { t, a.x + f * (b.x - a.x), a.y + f * (b.y - a.y) }; }
    // u: passes since the start, not wrapped
    void where(float u, float& ox, float& oy) const {
        ox = x; oy = y; if (move >= 1 && move <= 3) { if (!path || path->empty()) return; const float f = u - std::floor(u), t = move == 1 ? std::min(u, 1.f) : move == 2 ? f : ((int) std::floor(u) & 1) ? 1 - f : f; const auto q = on_(*path, t); ox += amount * (q.x - x); oy += amount * (q.y - y); }
        else if (move == 4) { ox += amount * .8f * std::cos(2 * kPi * u); oy += amount * .8f * std::sin(2 * kPi * u); } else if (move == 5) { const float t = u * 2 * kPi; ox += amount * (.55f * std::sin(t * .61f + .4f) + .4f * std::sin(t * 1.37f + 2)); oy += amount * (.55f * std::sin(t * .83f + 1.9f) + .4f * std::sin(t * 1.13f)); }
        ox = std::clamp(ox, -1.f, 1.f); oy = std::clamp(oy, -1.f, 1.f);
    }
};
} // namespace kg
