import { useNavigate } from "react-router";
import { motion } from "motion/react";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/Button";

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="relative z-10 grid min-h-full place-items-center p-6 text-center">
      <div>
        <motion.h1
          className="font-display text-[clamp(6rem,20vw,12rem)] font-bold leading-none text-gradient"
          animate={{ x: [0, -3, 3, 0], skewX: [0, 4, -4, 0], textShadow: ["0 0 0 #0000", "4px 0 #f472b6, -4px 0 #22d3ee", "0 0 0 #0000"] }}
          transition={{ duration: 0.35, repeat: Infinity, repeatDelay: 2.4 }}
        >
          404
        </motion.h1>
        <p className="mt-4 text-mute">This sector of space is uncharted.</p>
        <Button size="lg" className="mt-8" onClick={() => navigate("/")}>Return to base</Button>
        <Footer className="mt-12" />
      </div>
    </div>
  );
}
