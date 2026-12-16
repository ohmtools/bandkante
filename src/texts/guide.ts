// Die zusätzlichen Schritte der Anleitung (Abschnitt 13), jeweils am Anfang; die übrigen Schritte
// sind die Effekte mit ihren Texten.
export type GuideText = { title: string; text: string }

export const guideDe: Record<string, GuideText> = {
  'crystal.bandsForm': {
    title: 'Aus Niveaus werden Bänder',
    text: 'Einzelne Si-Atome haben scharfe 3s- und 3p-Niveaus. Nähern sich die Atome an, spalten die Niveaus auf und verschmelzen zu Bändern; dazwischen bleibt die Bandlücke W_g. Zieh den Atomabstand. (S. 24–25)',
  },
  'crystal.classes': {
    title: 'Metall, Halbleiter, Isolator',
    text: 'Die Bandlücke entscheidet: Metalle haben keine, Halbleiter eine kleine, Isolatoren eine große (Grenze bei etwa 4 eV, Ausnahme AlN). Vergleiche die Materialien im Diagramm. (S. 27, Zusatz Bandlücke)',
  },
  'crystal.bond': {
    title: 'Bindungsmodell',
    text: 'Jedes Si-Atom ist an vier Nachbarn gebunden. Reicht die Wärme, verlässt ein Elektron seine Bindung: Es wird frei beweglich, und zurück bleibt ein Loch, das als positive Ladung wandert. Beide entstehen als Paar und blitzen im Bauelement auf. (S. 29, 32–33)',
  },
  'crystal.dopants': {
    title: 'Donator und Akzeptor',
    text: 'Ein Phosphoratom bringt ein Elektron mehr mit (Donator, +), ein Boratom eines weniger (Akzeptor, −). Im Gitter sind sie Ionen, im Bänderdiagramm Niveaus dicht an W_L bzw. W_V. (S. 45–48)',
  },
  'crystal.diffusionBox': {
    title: 'Diffusion im Kastenmodell',
    text: 'Wo viele Teilchen sind, wandern im Mittel mehr weg als hinzu: Ein Dichtegefälle treibt einen Diffusionsstrom. Elektronen und Löcher diffundieren in dieselbe Richtung, ihre Ströme haben entgegengesetztes Vorzeichen. Licht macht in der Mitte ein Gefälle. (S. 76–78)',
  },
  'junction.thoughtExperiment': {
    title: 'Gedankenexperiment: p und n zusammenbringen',
    text: 'Bringt man ein p- und ein n-Gebiet zusammen, diffundieren Löcher nach rechts und Elektronen nach links und rekombinieren. Zurück bleiben die festen Ionen: Die Raumladungszone entsteht, ihr Feld hält die Diffusion auf. (S. 99–103)',
  },
  'junction.driftDiffusion': {
    title: 'Gleichgewicht von Diffusion und Drift',
    text: 'Ohne Spannung heben sich je Trägerart Diffusion (über das Gefälle) und Drift (im Feld der RLZ) genau auf. Das Fermi-Niveau ist ortskonstant. (S. 113–115)',
  },
  'bipolar.structure': {
    title: 'Aufbau und Zählpfeile',
    text: 'Drei Gebiete: hoch dotierter Emitter, dünne Basis, schwach dotierter Kollektor. U_BE steuert, U_CE liefert die Energie; die Ströme I_E, I_B, I_C stehen auf den Drähten. (S. 183)',
  },
  'bipolar.parts': {
    title: 'Stromanteile ①–④',
    text: '① Elektronen kommen vom Emitter bis zum Kollektor durch, ② Löcher diffundieren aus der Basis in den Emitter, ③ Elektronen rekombinieren in der Basis, ④ der Sperrstrom des BC-Übergangs. Die Linse „Ströme“ zeigt die Aufteilung. (S. 188)',
  },
  'mosfet.structure': {
    title: 'Aufbau',
    text: 'Zwei n⁺-Wannen (Source, Drain) im p-Substrat, darüber das dünne Oxid und das Gate. Kanallänge L und Oxiddicke d_ox bestimmen C_ox. (S. 263–264)',
  },
  'mosfet.capacitor': {
    title: 'Gate, Oxid und Kanal als Kondensator',
    text: 'Gate und Kanal bilden einen Kondensator mit dem Oxid dazwischen: Je höher U_GS über U_th, desto mehr Elektronen sammeln sich im Kanal, Q_K = C′_ox·(U_GS − U_th). (S. 272)',
  },
}

export const guideEn: Record<string, GuideText> = {
  'crystal.bandsForm': {
    title: 'From levels to bands',
    text: 'Single Si atoms have sharp 3s and 3p levels. As the atoms approach, the levels split and merge into bands; the band gap W_g remains in between. Drag the atomic distance. (p. 24–25)',
  },
  'crystal.classes': {
    title: 'Metal, semiconductor, insulator',
    text: 'The band gap decides: metals have none, semiconductors a small one, insulators a large one (limit at about 4 eV, exception AlN). Compare the materials in the chart. (p. 27, supplement band gap)',
  },
  'crystal.bond': {
    title: 'Bond model',
    text: 'Each Si atom is bonded to four neighbours. With enough heat an electron leaves its bond: it becomes mobile and leaves a hole behind that moves as a positive charge. Both are created as a pair and flash in the device. (p. 29, 32–33)',
  },
  'crystal.dopants': {
    title: 'Donor and acceptor',
    text: 'A phosphorus atom brings one more electron (donor, +), a boron atom one fewer (acceptor, −). In the lattice they are ions, in the band diagram levels close to W_L and W_V. (p. 45–48)',
  },
  'crystal.diffusionBox': {
    title: 'Diffusion in the box model',
    text: 'Where there are many particles, on average more leave than arrive: a density gradient drives a diffusion current. Electrons and holes diffuse the same way, their currents have opposite signs. Light creates a gradient in the middle. (p. 76–78)',
  },
  'junction.thoughtExperiment': {
    title: 'Thought experiment: bringing p and n together',
    text: 'Bring a p and an n region together: holes diffuse to the right, electrons to the left, and they recombine. The fixed ions remain: the depletion zone forms, its field stops the diffusion. (p. 99–103)',
  },
  'junction.driftDiffusion': {
    title: 'Balance of diffusion and drift',
    text: 'Without voltage, diffusion (down the gradient) and drift (in the depletion field) cancel exactly for each carrier type. The Fermi level is constant in space. (p. 113–115)',
  },
  'bipolar.structure': {
    title: 'Structure and reference arrows',
    text: 'Three regions: a highly doped emitter, a thin base, a lightly doped collector. U_BE controls, U_CE supplies the energy; the currents I_E, I_B, I_C sit on the wires. (p. 183)',
  },
  'bipolar.parts': {
    title: 'Current components ①–④',
    text: '① electrons get from the emitter to the collector, ② holes diffuse from the base into the emitter, ③ electrons recombine in the base, ④ the reverse current of the BC junction. The lens “Currents” shows the split. (p. 188)',
  },
  'mosfet.structure': {
    title: 'Structure',
    text: 'Two n⁺ wells (source, drain) in the p substrate, above them the thin oxide and the gate. Channel length L and oxide thickness d_ox set C_ox. (p. 263–264)',
  },
  'mosfet.capacitor': {
    title: 'Gate, oxide and channel as a capacitor',
    text: 'Gate and channel form a capacitor with the oxide in between: the higher U_GS above U_th, the more electrons gather in the channel, Q_K = C′_ox·(U_GS − U_th). (p. 272)',
  },
}
