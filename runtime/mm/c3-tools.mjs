import { packages } from './skill-catalog.mjs'
import {skillsDirectory} from "./skills.mjs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
const root=skillsDirectory();
export const {boardQuality}=await import(pathToFileURL(join(root,packages.geometry,"scripts","board-quality.mjs")));
export const officialScripts=join(root,packages.project,"scripts");
export const {default:cli}=await import(pathToFileURL(join(officialScripts,"lib","cli.js")));
export const {routeScope,shortenPairs,climateUsb,measureRoutes,assessRoute,reviewCopper,repairBends,endpointConflicts}=await import(
  pathToFileURL(join(root,packages.geometry,"scripts","whole-board.mjs")));

export const {groundBridge}=await import(pathToFileURL(join(root,packages.geometry,"scripts","ground-bridge.mjs")));
