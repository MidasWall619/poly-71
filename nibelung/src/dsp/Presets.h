// Each preset starts from the plain panel and changes what its text says. Cables: input<output.
#pragma once
#include <vector>
namespace nib {
struct Preset { const char* group; const char* name; const char* text; };
inline const std::vector<Preset>& presets() {
    static const std::vector<Preset> p = {
        { "THE ORIGINALS", "All Eight, Equal Parts", "freq1=440" },
        { "THE ORIGINALS", "1934 Telephone Line", "y=1 freq1=620 wave1=0 drive=3" },
        { "THE ORIGINALS", "1961 Bode Ring", "x=0.7071 y=0.7071 freq1=330 wave1=0" },
        { "THE ORIGINALS", "1969 Putney Ring", "x=1 freq1=523 wave1=0 drive=4" },
        { "THE ORIGINALS", "1970 ARP, Squared Off", "x=0.7071 y=-0.7071 freq1=294 wave1=5 output=-3" },
        { "THE ORIGINALS", "1971 Maestro Fusion Lead", "y=-1 freq1=740 wave1=2 drive=6 msquelch=0.4 output=-2" },
        { "THE ORIGINALS", "1973 Analyzer Basement", "x=-0.7071 y=-0.7071 freq1=98 wave1=3 afilter=1 drive=2 mix=0.6 output=-3" },
        { "THE ORIGINALS", "1970s Serge, Half Open", "x=-1 freq1=185 wave1=4 samp=0.3" },
        { "THE ORIGINALS", "1998 Mooger on the Floor", "x=-0.7071 y=0.7071 freq1=277 wave1=1 mod1=0.12 lforate=5 mix=0.7" },
        { "HISTORY LESSONS", "Skaro, 1963", "y=1 freq1=30 wave1=0 drive=8 tone=5200 car1=3 output=-4" },
        { "HISTORY LESSONS", "Mantra Piano", "x=0.5 y=0.5 freq1=220 wave1=0 mix=0.75" },
        { "HISTORY LESSONS", "Cologne, Third Programme", "x=0.35 y=0.9 freq1=1150 wave1=0 sig2<ring1 car2<car2 freq2=47 drive=4 output=3" },
        { "HISTORY LESSONS", "Agharta Haze", "y=-0.95 x=0.1 freq1=415 wave1=2 drive=12 mod1=0.35 mod1<env envsens=18 mix=0.72 output=-5" },
        { "HISTORY LESSONS", "Krell Bells", "x=0.2 y=0.55 freq1=1380 ratio2=2 freq2=873 car1<car2 car2<car2 wave1=0 up=0.35 return=0.3 echo=180" },
        { "TUNED TO YOU", "Octave Below", "x=-0.7071 y=0.7071 follow1=2 ratio1=0.5 wave1=1 mix=0.6" },
        { "TUNED TO YOU", "Glass Fifth", "x=0.6 y=0.3 follow1=2 ratio1=1.5 wave1=0 mix=0.7" },
        { "TUNED TO YOU", "Gamelan Keys", "x=0.3 y=0.3 follow1=1 ratio1=1.41 follow2=1 ratio2=2.76 car2<car2 car4<car2 wave1=0" },
        { "TUNED TO YOU", "Square Against Itself", "x=-0.9 y=-0.2 car7<input car4<input car8<input sig7=3 drive=6" },
        { "REWIRED", "Ring of Rings", "x=0.3 y=-0.5 sig2<ring1 sig3<ring2 sig4<ring3 car2<car2 car4<car2 freq1=210 freq2=3.1 sig2=4 sig3=4 sig4=4" },
        { "REWIRED", "One Diode Pulled", "y=1 diode11=2 freq1=165 wave1=0 drive=8 car1=2 output=-4" },
        { "REWIRED", "Bridge, Not Ring", "y=1 diode12=1 diode13=1 freq1=55 drive=14 output=-2 trima1=0.3" },
        { "REWIRED", "Broken Bode, Red Lights", "x=0.7071 y=0.7071 metal2=3 diode21=2 freq1=392 drive=10 trimb2=0.6 output=-2" },
        { "REWIRED", "Rings Carry Rings", "x=-0.5 y=-0.6 car5<ring8 car6<ring7 car7<car2 freq1=311 freq2=466 wave2=0 car5=8 car6=10" },
        { "REWIRED", "The Snake Eats Its Tail", "x=-0.3 y=0.4 freq1=147 return=0.72 echo=7 drive=2 output=-5 mod1=0.05 lforate=0.2" },
        { "MOTION", "Slow Procession", "x=0.85 y=0.2 spin=1 lforate=0.12 lfoshape=2 freq1=262 mix=0.8" },
        { "MOTION", "Swirling Tremolo", "x=0.6 y=0.6 freq1=5.2 wave1=0 stereo=180 output=3" },
        { "MOTION", "Random Radio", "x=0.1 y=-0.7 lfoshape=3 lforate=7 mod1=0.9 freq1=700 wave1=1 squelch=0.35" },
        { "MOTION", "Touch Siren", "x=-0.6 y=0.5 mod1<env mod1=0.8 envsens=22 envrel=420 freq1=140 wave1=1" },
        { "SHIFTED", "Barber Pole Up", "blend=0 up=1 freq2=1.3 return<up return=0.72 echo=95 mix=0.5 output=-3" },
        { "SHIFTED", "Spiral Echo, Falling", "blend=0 down=1 freq2=24 return<down return=0.7 echo=330 mix=0.5 output=-2" },
        { "SHIFTED", "Ring Left of the Shift", "x=0.5 y=0.1 freq1=233 shift<blend blend=0.5 up=0.8 freq2=61 stereo=90" },
        { "SHIFTED", "Detuned Twins", "blend=0 up=0.7 down=0.7 freq2=3.4 stereo=120 mix=0.5 output=-3" },
        { "BENT", "Every Note Is Wind", "x=1 y=0 freq1=277 wave1=0 drive=4 part34=0.75 r3.carrier~hiss clip1=0.874 output=6" },
        { "BENT", "Transistors Lose Count", "x=1 y=0 freq1=277 wave1=0 drive=4 part35=1 part34=0 fit36=1 r3.carrier~r3.signal clip1=0.874 squelch=0.3" },
        { "BENT", "Putney Has Hiccups", "x=1 y=0 freq1=277 wave1=0 drive=4 freq2=3.1 part31=1 r3.signal~car2 clip1=0.433 r3.out~r3.carrier clip2=0.895 battery=0.6 squelch=0.3" },
        { "BENT", "Crossed Wires, 1970", "x=0.7071 y=-0.7071 freq1=277 wave1=0 drive=4 part45=0 r4.carrier~r4.signal clip1=0.6 r4.core~r4.out clip2=0.412 drive=14 squelch=0.35 output=3" },
        { "BENT", "Two Cases, One Wire", "x=0.7071 y=-0.7071 freq1=277 wave1=0 drive=4 fit43=1 fit41=1 part46=0.75 r4.carrier~r6.signal clip1=0.79 output=-4" },
        { "BENT", "Gate Stutter", "y=-1 freq1=440 wave1=2 drive=4 fit53=1 msquelch=0.6 output=2" },
        { "BENT", "Twelve Volts of Fuzz", "x=-0.7071 y=-0.7071 freq1=277 drive=2 fit63=1 r6.carrier~minus clip1=0.811 output=-12 mix=0.8" },
        { "BENT", "Serge on a Dead Battery", "x=-1 freq1=277 wave1=0 drive=4 part76=0.75 r7.out~r7.signal clip1=0.65 battery=0.1 output=4 squelch=0.25" },
        { "BENT", "Argument Between Friends", "x=-1 freq1=277 wave1=0 drive=4 part75=0.25 part76=0.75 r7.signal~r4.core clip1=0.461 r7.core~r7.signal clip2=0.972" },
        { "BENT", "Whistle While It Works", "x=-0.7071 y=0.7071 follow1=2 ratio1=2 wave1=0 drive=14 r8.carrier~r8.core clip1=0.72 squelch=0.35 output=-2" },
        { "BENT", "Switchboard Chatter", "y=1 freq1=277 freq2=2.6 wave1=0 drive=4 part14=1 fit16=2 r1.core~r1.out clip1=0.475 r1.signal~car2 clip2=0.867 drive=12 squelch=0.3 output=5" },
        { "BENT", "Bode Meets the Weather", "x=0.7071 y=0.7071 freq1=277 wave1=0 drive=4 part26=0 part24=1 r2.core~hiss clip1=0.42 drive=10 squelch=0.3 output=3" },
        { "SIDECHAIN", "Two Tracks, One Ring", "x=0.5 y=0.6 wave1=7" },
        { "SIDECHAIN", "Drums Open the Ring", "x=0.2 y=-0.3 car4<side car5<side car3<side car4=14 car5=14 car3=14 freq1=440" },
    };
    return p;
}
constexpr int kDefaultPreset = 0;
}
