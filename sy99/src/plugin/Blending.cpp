// The message side of the joystick: the four sounds, recorded moves, and the patch shelf.
#include "PluginProcessor.h"
using namespace kg;

Sound KagamiProcessor::capture() const { Sound s; s.p = current(); s.p.group = "Patches"; for (int i = 0; i < kImage; ++i) s.set[(size_t) i] = get(kImageAt + i); s.path = drawn; s.a = pics[0]; s.b = pics[1]; return s; }
SoundPtr KagamiProcessor::sound(int k) const { return k == sel ? std::make_shared<const Sound>(capture()) : cor[(size_t) k]; }
void KagamiProcessor::adopt(const Sound& s) {
    for (int i = 0; i < kImage; ++i) { auto* q = params[(size_t) (kImageAt + i)]; const float y = q->convertTo0to1((float) s.set[(size_t) i]); if (!juce::approximatelyEqual(y, q->getValue())) q->setValueNotifyingHost(y); }
    { const juce::ScopedLock l(files); drawn = s.path; pics[0] = s.a; pics[1] = s.b; } apply(s.p); updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true));
}
// While the faders travel from one sound to the next, the audio side plays the stored copies.
void KagamiProcessor::chooseCorner(int k) {
    if (k == sel || !cor[(size_t) k]) return; const SoundPtr next = cor[(size_t) k]; cor[(size_t) sel] = std::make_shared<const Sound>(capture()); settling = true; hand(); sel = k; adopt(*next); settling = false; cor[(size_t) k] = nullptr; hand(); ++changes;
}
void KagamiProcessor::putSound(int k, const Sound& s) { if (k == sel) { adopt(s); return; } for (int e = 0; e < 4; ++e) if (s.p.e(e, WaveBank) == 0) Library::get()->ensure(s.p.e(e, WaveNo)); if (s.p.c(Mode) == 10) for (auto& d : s.p.drum) if (d[DrBank] == 0) Library::get()->ensure(d[DrWave]); cor[(size_t) k] = std::make_shared<const Sound>(s); hand(); ++changes; }
void KagamiProcessor::clearCorner(int k) { if (k == sel) { int other = -1; for (int i = 0; i < 4; ++i) if (i != k && cor[(size_t) i]) other = i; if (other < 0) return; chooseCorner(other); } cor[(size_t) k] = nullptr; hand(); ++changes; }
void KagamiProcessor::growCorner(int k) {
    const auto old = there(k) ? sound(k) : nullptr; Sound s = old ? *old : capture(); if (!s.a) s.a = pics[0] ? pics[0] : ownPicture(k * 3 % kOwnPictures); const bool two = modeInfo(s.p.c(Mode)).elements > 1; s.p = kg::grown(*s.a, ++seed, two); s.p.name = juce::String(s.a->name).substring(0, 13).toStdString() + " " + std::to_string(seed % 100); putSound(k, s);
}
void KagamiProcessor::growFour(int side) {
    const auto a = pics[side] ? pics[side] : ownPicture(0), b = pics[1 - side]; Sound s = capture(); s.a = a; s.b = b; const int first = seed; for (int k = 0; k < 4; ++k) { Sound q = s; q.p = kg::grown(*a, first + k, k & 1); q.p.name = juce::String(a->name).substring(0, 13).toStdString() + " " + std::to_string((first + k) % 100 + 1); putSound(k, q); } seed = first + 4; startBlend(true);
}
void KagamiProcessor::startBlend(bool on) { if (on != (get(BlendOn) != 0)) set(BlendOn, on); ++changes; }
void KagamiProcessor::meltDown() {
    std::array<SoundPtr, 4> keepAlive; const Sound* s[4]; std::array<bool, 4> here; for (int k = 0; k < 4; ++k) { if (there(k)) keepAlive[(size_t) k] = sound(k); s[k] = keepAlive[(size_t) k].get(); here[(size_t) k] = s[k] != nullptr; } float w[4]; Stick::weigh(liveX, liveY, here, w); Sound m = melted(s, w); settle(m.p, (float) get(BlendHold) / 127); startBlend(false); adopt(m);
}

// ---- the stick ----
void KagamiProcessor::moveStick(float x, float y) { x = juce::jlimit(-1.f, 1.f, x); y = juce::jlimit(-1.f, 1.f, y); drag(StickX, juce::roundToInt(x * kStick)); drag(StickY, juce::roundToInt(y * kStick)); liveX = x; liveY = y; takeStick(); }
void KagamiProcessor::record(bool on) {
    if (on) { taking = waitingForStick = true; moves.clear(); if (get(MoveKind) != 0) set(MoveKind, 0); hand(); return; }
    taking = false; if (moves.size() < 2) { moves.clear(); hand(); return; } const float len = juce::jmax(.05f, moves.back().t); for (auto& p : moves) p.t /= len; moveSeconds = len; hand(); set(MoveKind, 1); set(MoveAmount, 127); set(MoveSpeed, 64); ++changes;
}
void KagamiProcessor::takeStick() {                                 // the recording starts with the first move, not with the button
    if (!taking) return; const double t = juce::Time::getMillisecondCounterHiRes() / 1000; if (waitingForStick) { waitingForStick = false; takeStart = t; } const float at = (float) (t - takeStart); if (at > 30) { record(false); return; } if (!moves.empty() && at <= moves.back().t) return; moves.push_back({ at, liveX, liveY });
}
void KagamiProcessor::setMove(std::vector<StickPoint> p, float seconds) { moves = std::move(p); moveSeconds = juce::jlimit(.05f, 60.f, seconds); hand(); ++changes; }
std::vector<StickPoint> readMove(const juce::String& s) { std::vector<StickPoint> r; juce::StringArray a; a.addTokens(s, ";", {}); for (auto& q : a) { juce::StringArray f; f.addTokens(q, ",", {}); if (f.size() == 3 && r.size() < 8000) { const StickPoint p { juce::jlimit(0.f, 1.f, f[0].getFloatValue()), juce::jlimit(-1.f, 1.f, f[1].getFloatValue()), juce::jlimit(-1.f, 1.f, f[2].getFloatValue()) }; if (r.empty() || p.t >= r.back().t) r.push_back(p); } } return r; }

// ---- sounds as text: by name, so that later versions can still read them ----
juce::String KagamiProcessor::pictureText(const PicturePtr& p) const {
    if (!p) return {}; for (auto& c : coded) if (c.first == p) return c.second; juce::String t; for (int i = 0; i < kOwnPictures && t.isEmpty(); ++i) if (p->name == kPictureNames[i] && ownPicture(i)->d == p->d) t = "#" + juce::String(i);
    if (t.isEmpty()) { juce::Image im(juce::Image::RGB, kPicW, kPicH, false); { juce::Image::BitmapData d(im, juce::Image::BitmapData::writeOnly); for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) { const auto* q = p->px(x, y); d.setPixelColour(x, y, juce::Colour(q[0], q[1], q[2])); } } juce::MemoryOutputStream o; juce::PNGImageFormat().writeImageToStream(im, o); t = juce::String(p->name).replaceCharacter('|', ' ') + "|" + juce::Base64::toBase64(o.getData(), o.getDataSize()); }
    if (coded.size() > 12) coded.erase(coded.begin()); coded.push_back({ p, t }); return t;
}
static PicturePtr textPicture(const juce::String& t) {
    if (t.isEmpty()) return {}; if (t.startsWithChar('#')) return ownPicture(juce::jlimit(0, kOwnPictures - 1, t.substring(1).getIntValue())); juce::MemoryOutputStream o; if (!juce::Base64::convertFromBase64(o, t.fromFirstOccurrenceOf("|", false, false))) return {}; auto im = juce::ImageFileFormat::loadFrom(o.getData(), o.getDataSize()); if (!im.isValid() || im.getWidth() != kPicW || im.getHeight() != kPicH) return {};
    im = im.convertedToFormat(juce::Image::RGB); auto p = std::make_shared<Picture>(); p->name = t.upToFirstOccurrenceOf("|", false, false).toStdString(); juce::Image::BitmapData d(im, juce::Image::BitmapData::readOnly); for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) { const auto c = d.getPixelColour(x, y); auto* q = p->px(x, y); q[0] = c.getRed(); q[1] = c.getGreen(); q[2] = c.getBlue(); } return p;
}
std::unique_ptr<juce::XmlElement> KagamiProcessor::toXml(const Sound& s) const {
    auto x = std::make_unique<juce::XmlElement>("SOUND"); x->setAttribute("name", juce::String(s.p.name)); juce::String v, i, w; for (int k = 0; k < kTotal; ++k) if (s.p.v[(size_t) k] != defs()[(size_t) k].start) v << defs()[(size_t) k].id << ":" << (int) s.p.v[(size_t) k] << " "; for (int k = 0; k < kImage; ++k) if (s.set[(size_t) k] != imageDefs()[(size_t) k].start) i << imageDefs()[(size_t) k].id << ":" << s.set[(size_t) k] << " "; for (auto& p : s.path) w << p.x << "," << p.y << ";";
    x->setAttribute("v", v); x->setAttribute("img", i); if (w.isNotEmpty()) x->setAttribute("path", w); if (s.p.c(Mode) == 10) { juce::String d; for (auto& k : s.p.drum) for (int16_t q : k) d << (int) q << " "; x->setAttribute("drums", d); } if (s.a) x->setAttribute("picA", pictureText(s.a)); if (s.b) x->setAttribute("picB", pictureText(s.b)); return x;
}
Sound KagamiProcessor::fromXml(const juce::XmlElement& x) {
    static const std::map<juce::String, int> ids = [] { std::map<juce::String, int> m; for (int k = 0; k < kTotal; ++k) m[defs()[(size_t) k].id] = k; for (int k = 0; k < kImage; ++k) m[imageDefs()[(size_t) k].id] = kImageAt + k; return m; }(); Sound s; s.p.name = x.getStringAttribute("name", "Patch").toStdString(); s.p.group = "Patches";
    for (const char* a : { "v", "img" }) { juce::StringArray t; t.addTokens(x.getStringAttribute(a), " ", {}); for (auto& q : t) { const auto f = ids.find(q.upToFirstOccurrenceOf(":", false, false)); if (f == ids.end()) continue; const Def& d = def(f->second); const int v = juce::jlimit(d.low, d.high, q.fromFirstOccurrenceOf(":", false, false).getIntValue()); if (f->second < kTotal) s.p.v[(size_t) f->second] = (int16_t) v; else s.set[(size_t) (f->second - kImageAt)] = v; } }
    juce::StringArray t; t.addTokens(x.getStringAttribute("path"), ";", {}); for (auto& q : t) if (q.containsChar(',') && s.path.size() < 4096) s.path.push_back({ juce::jlimit(0.f, 1.f, q.upToFirstOccurrenceOf(",", false, false).getFloatValue()), juce::jlimit(0.f, 1.f, q.fromFirstOccurrenceOf(",", false, false).getFloatValue()) });
    if (x.hasAttribute("drums")) { juce::StringArray d; d.addTokens(x.getStringAttribute("drums"), " ", {}); int n = 0; for (auto& k : s.p.drum) for (int f = 0; f < kDrum; ++f, ++n) if (n < d.size() && d[n].isNotEmpty()) { const Def& q = def(kDrumAt + f); k[(size_t) f] = (int16_t) juce::jlimit(q.low, q.high, d[n].getIntValue()); } }
    s.a = textPicture(x.getStringAttribute("picA")); s.b = textPicture(x.getStringAttribute("picB")); return s;
}

// ---- the shelf ----
juce::File& KagamiProcessor::shelfFolder() {
#if JUCE_MAC
    static juce::File f = juce::File::getSpecialLocation(juce::File::userHomeDirectory).getChildFile("Library/Audio/Presets/PolyEmu/Kagami");
#else
    static juce::File f = juce::File::getSpecialLocation(juce::File::userDocumentsDirectory).getChildFile("Kagami/Patches");
#endif
    return f;
}
const std::vector<KagamiProcessor::Kept>& KagamiProcessor::shelf(bool again) {
    if (looked && !again) return kept; looked = true; std::vector<Kept> r; auto all = shelfFolder().findChildFiles(juce::File::findFiles, false, "*.kagami"); all.sort(); for (auto& f : all) {
        if (r.size() >= 500) break; bool had = false; for (auto& k : kept) if (k.file == f && f != lastKept) { r.push_back(k); had = true; break; } if (had) continue; const auto x = juce::parseXML(f); if (!x || !x->hasTagName("KAGAMI_PATCH")) continue; Kept k { f, x->getStringAttribute("name", f.getFileNameWithoutExtension()), juce::jlimit(1, 4, x->getIntAttribute("sounds", 1)), {} }; juce::MemoryOutputStream o; if (juce::Base64::convertFromBase64(o, x->getStringAttribute("thumb"))) k.thumb = juce::ImageFileFormat::loadFrom(o.getData(), o.getDataSize()); r.push_back(k); }
    std::sort(r.begin(), r.end(), [](const Kept& a, const Kept& b) { return a.name.compareNatural(b.name) < 0; }); kept = std::move(r); return kept;
}
KagamiProcessor::Report KagamiProcessor::keep(const juce::String& wish, bool whole) {
    juce::String n = wish.trim().substring(0, 40); if (n.isEmpty()) n = "Patch"; if (!shelfFolder().createDirectory()) return { false, "Could not make the patch folder" }; juce::File f = shelfFolder().getChildFile(juce::File::createLegalFileName(n) + ".kagami"); if (f.exists()) { f = f.getNonexistentSibling(); n = f.getFileNameWithoutExtension(); }
    juce::XmlElement x("KAGAMI_PATCH"); x.setAttribute("format", 1); x.setAttribute("name", n); int count = 0; std::array<SoundPtr, 4> all; for (int k = 0; k < 4; ++k) if (whole ? there(k) : k == sel) { all[(size_t) k] = sound(k); auto e = toXml(*all[(size_t) k]); e->setAttribute("at", whole ? k : 0); if (!whole) e->setAttribute("name", n.substring(0, 20)); x.addChildElement(e.release()); ++count; } x.setAttribute("sounds", count); x.setAttribute("blend", whole ? 1 : 0); x.setAttribute("corner", whole ? sel : 0);
    if (whole) { juce::String v; for (int i = BlendHow; i < kFaders; ++i) v << def(i).id << ":" << get(i) << " "; x.setAttribute("stick", v); juce::String m; for (auto& p : moves) m << p.t << "," << p.x << "," << p.y << ";"; x.setAttribute("move", m); x.setAttribute("seconds", moveSeconds); }
    // a small picture for the shelf: one picture, or the four of a blend side by side
    juce::Image im(juce::Image::RGB, 128, 64, true); int col = 0; for (int k = 0; k < 4; ++k) if (all[(size_t) k]) { if (const auto& p = all[(size_t) k]->a) { const int w = 128 / count; for (int y = 0; y < 64; ++y) for (int i = 0; i < w; ++i) { const auto c = p->get((i * count + k) * 4, y * 4); im.setPixelAt(col * w + i, y, juce::Colour::fromFloatRGBA(c.r, c.g, c.b, 1)); } } ++col; } juce::MemoryOutputStream o; juce::PNGImageFormat().writeImageToStream(im, o); x.setAttribute("thumb", juce::Base64::toBase64(o.getData(), o.getDataSize()));
    if (!x.writeTo(f)) return { false, "Could not write the patch" }; if (!whole) name = n.substring(0, 20); lastKept = f; shelf(true); lastKept = juce::File(); ++changes; return { true, "Kept: " + n };
}
KagamiProcessor::Report KagamiProcessor::recall(const juce::File& f, int into) {
    const auto x = juce::parseXML(f); if (!x || !x->hasTagName("KAGAMI_PATCH")) return { false, "Not a Kagami patch" }; const juce::String n = x->getStringAttribute("name", f.getFileNameWithoutExtension()); std::array<SoundPtr, 4> s; int any = -1; for (auto* e : x->getChildWithTagNameIterator("SOUND")) { const int k = juce::jlimit(0, 3, e->getIntAttribute("at")); s[(size_t) k] = std::make_shared<const Sound>(fromXml(*e)); any = k; } if (any < 0) return { false, "That patch is empty" };
    const auto each = [&](auto fn) { juce::StringArray t; t.addTokens(x->getStringAttribute("stick"), " ", {}); for (auto& q : t) for (int i = BlendHow; i < kFaders; ++i) if (q.upToFirstOccurrenceOf(":", false, false) == juce::String(def(i).id)) fn(i, q.fromFirstOccurrenceOf(":", false, false).getIntValue()); };
    if (into >= 0) {                                                // a whole blend takes one corner as the mixture it was kept at
        if (!x->getBoolAttribute("blend")) { Sound one = *s[(size_t) any]; one.p.name = n.toStdString(); putSound(into, one); return { true, n + " is now sound " + juce::String::charToString("ABCD"[into]) }; } float px = 0, py = 0; each([&](int i, int v) { if (i == StickX) px = (float) v / kStick; if (i == StickY) py = (float) v / kStick; }); const Sound* q[4]; std::array<bool, 4> here; for (size_t k = 0; k < 4; ++k) { q[k] = s[k].get(); here[k] = q[k] != nullptr; } float w[4]; Stick::weigh(px, py, here, w); Sound m = melted(q, w); m.p.name = n.toStdString(); putSound(into, m); return { true, n + ", melted, is now sound " + juce::String::charToString("ABCD"[into]) };
    }
    if (!x->getBoolAttribute("blend")) { startBlend(false); Sound one = *s[(size_t) any]; one.p.name = n.toStdString(); adopt(one); return { true, n }; }
    const int c0 = juce::jlimit(0, 3, x->getIntAttribute("corner")), c = s[(size_t) c0] ? c0 : any; settling = true; for (size_t k = 0; k < 4; ++k) cor[k] = s[k]; hand(); sel = c; adopt(*s[(size_t) c]); cor[(size_t) c] = nullptr; settling = false; moves = readMove(x->getStringAttribute("move")); moveSeconds = juce::jlimit(.05f, 60.f, (float) x->getDoubleAttribute("seconds", 2)); hand(); each([&](int i, int v) { if (get(i) != v) set(i, v); }); for (int k = 0; k < 4; ++k) if (s[(size_t) k]) for (int e = 0; e < 4; ++e) if (s[(size_t) k]->p.e(e, WaveBank) == 0) Library::get()->ensure(s[(size_t) k]->p.e(e, WaveNo)); startBlend(true); return { true, n };
}
void KagamiProcessor::discard(const juce::File& f) { if (f.isAChildOf(shelfFolder()) && f.hasFileExtension("kagami")) f.moveToTrash(); shelf(true); ++changes; }
