.include models.inc
VP p 0 12
VM m 0 -9
* expo
Q20 n20 fc t N5172
R78 p n20 1.8k
Q21 t n20 p P4288
C31 p n20 10n
R77 fc 0 1k
Q24 i0 0 t N5172
R86 t m 1.5k
* bias top
R80 p b23 1k
R79 b23 m 4.7k
Q23 p b23 top N5172
R81 top m 8.2k
* input
R82 p b22 150k
R83 b22 0 27k
R84 vin x 8.2k
R85 x 0 2.2k
C32 b22 x 16u
Q22 l0 b22 i0 N5172
Q25 r0 b25 i0 N5172
R288 i0 0 1Meg
D10 top l5a D4148
D11 l5a l5b D4148
D12 l5b l4 D4148
D17 top r5a D4148
D18 r5a r5b D4148
D19 r5b r4 D4148
C33 l4 r4 100n
D13 l4 l3 D4148
D20 r4 r3 D4148
C34 l3 r3 100n
D14 l3 l2 D4148
D21 r3 r2 D4148
C35 l2 r2 100n
D15 l2 l1 D4148
D22 r2 r1 D4148
C36 l1 r1 100n
D16 l1 l0 D4148
D23 r1 r0 D4148
* amp
R92 p c27 15k
Q27 c27 l4 e27 BC169
R93 e27 m 68k
R94 p c28 15k
Q28 c28 r4 e28 BC169
R95 e28 m 68k
R93X e27 e28 10k
R96 p e29 2.7k
Q29 m c27 e29 P4288
R98 p e30 2.7k
R97 e29 e30 470
Q30 b31 c28 e30 P4288
R99 b31 m 15k
R101 p c31 470
Q31 c31 b31 out N5172
R102 out m 2.7k
C39 out ol 16u
RL ol 0 5k
* feedback
R87 p b25 100k
R88 out b25 22k
C37 b25 fd 100u
J26 fd g 0 J5163
R89 g 0 220k
R90 g vr 220k
C38 g fa 47n
R91 fa 0 1.8k
R100 fa out 68k
