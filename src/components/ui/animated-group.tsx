"use client";

import * as React from "react";
import { motion, type Variants } from "motion/react";

export type AnimatedGroupVariants = {
  container?: Variants;
  item?: Variants;
};

type AnimatedGroupProps = Omit<
  React.ComponentProps<typeof motion.div>,
  "children" | "variants"
> & {
  children: React.ReactNode;
  variants: AnimatedGroupVariants;
};

export function AnimatedGroup({ children, variants, ...props }: AnimatedGroupProps) {
  return (
    <motion.div initial="hidden" animate="visible" variants={variants.container} {...props}>
      {React.Children.map(children, (child, index) => {
        if (!React.isValidElement(child)) {
          return child;
        }

        return (
          <motion.div key={child.key ?? index} variants={variants.item}>
            {child}
          </motion.div>
        );
      })}
    </motion.div>
  );
}