import { Router, type IRouter } from "express";
import healthRouter from "./health";
import signalsRouter from "./signals";
import analysisRouter from "./analysis";
import forexRouter from "./forex";

const router: IRouter = Router();

router.use(healthRouter);
router.use(signalsRouter);
router.use(analysisRouter);
router.use(forexRouter);

export default router;
