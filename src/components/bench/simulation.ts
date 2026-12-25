import { createContext, useContext } from "solid-js";

import type { Simulation } from "~/lib/settings";

/** The bench is made anew for each simulation, so for its parts it is a constant. */
export const SimulationContext = createContext<Simulation>();

export const useSimulation = () => useContext(SimulationContext);
