import type { ComponentProps } from "react";
import { motion, type Variants } from "motion/react";

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.08 } },
};
export const item: Variants = {
  hidden: { opacity: 0, y: 16, filter: "blur(6px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { type: "spring", stiffness: 220, damping: 24 } },
};

/** Children wrapped in <Stagger.Item> cascade in one after another. */
export function Stagger(props: ComponentProps<typeof motion.div>) {
  return <motion.div variants={container} initial="hidden" animate="show" {...props} />;
}
Stagger.Item = function StaggerItem(props: ComponentProps<typeof motion.div>) {
  return <motion.div variants={item} {...props} />;
};
