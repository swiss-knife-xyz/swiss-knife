"use client";

import { Box, Link } from "@chakra-ui/react";
import { ArrowUpRight, Heart } from "lucide-react";
import { useLayoutEffect, useState } from "react";

const roundEnd = Date.parse("2027-01-11T09:59:00Z");

function countdown(seconds: number) {
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${Math.floor(seconds / 86400)}d ${pad((seconds / 3600) % 24)}h ${pad((seconds / 60) % 60)}m ${pad(seconds % 60)}s`;
}

export function WinterQfBanner() {
  // Keep the server and first client render empty, even on cached pages.
  const [seconds, setSeconds] = useState(0);

  useLayoutEffect(() => {
    let timer: number;
    function update() {
      window.clearTimeout(timer);
      const remaining = Math.max(0, roundEnd - Date.now());
      setSeconds(Math.ceil(remaining / 1000));
      if (remaining > 0) {
        timer = window.setTimeout(update, remaining % 1000 || 1000);
      }
    }

    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
    };
  }, []);

  if (!seconds) return null;

  return (
    <Link
      href="https://www.giveth.io/project/ethsh?roundId=239"
      isExternal
      aria-label="Support ETH.sh in Giveth Winter QF. Ends January 11, 2027 at 09:59 UTC (opens in a new tab)"
      display="flex"
      flexWrap="wrap"
      justifyContent="center"
      alignItems="center"
      columnGap={4}
      rowGap={1}
      px={3}
      py={2}
      minH="44px"
      w="full"
      position="relative"
      zIndex={2}
      bg="bg.muted"
      color="text.primary"
      fontSize="sm"
      _hover={{ color: "text.primary", textDecoration: "underline" }}
      _focusVisible={{
        outline: "2px solid",
        outlineColor: "text.primary",
        boxShadow: "none",
        outlineOffset: "-2px",
      }}
    >
      <Box
        as="span"
        display="inline-flex"
        alignItems="center"
        gap={1.5}
        fontWeight="semibold"
      >
        <Heart size={15} aria-hidden="true" />
        Support ETH.sh in Giveth Winter QF
        <ArrowUpRight size={16} aria-hidden="true" />
      </Box>
      <Box
        as="span"
        aria-hidden="true"
        fontFamily="mono"
        fontSize="xs"
        color="text.secondary"
      >
        {countdown(seconds)}
      </Box>
    </Link>
  );
}
