"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { getPath } from "@/utils";
import {
  HStack,
  Box,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Button,
} from "@chakra-ui/react";
import {
  FiBarChart,
  FiChevronDown,
  FiTarget,
  FiPlus,
  FiRefreshCw,
  FiZap,
  FiUser,
} from "react-icons/fi";
import { Layout } from "@/components/Layout";
import { Sidebar, SidebarItem } from "@/components/Sidebar";
import subdomains from "@/subdomains";

const SidebarItems: SidebarItem[] = [
  {
    name: "Tick ↔ Price",
    path: "tick-to-price",
    icon: FiBarChart,
  },
  {
    name: "Swap",
    path: "swap",
    icon: FiRefreshCw,
  },
  {
    name: "Pool Price to Target",
    path: "pool-price-to-target",
    icon: FiTarget,
  },
  {
    name: "Add Liquidity",
    path: "add-liquidity",
    icon: FiPlus,
  },
  {
    name: "Initialize Pool",
    path: "initialize-pool",
    icon: FiZap,
  },
  {
    name: "Positions",
    path: "positions",
    icon: FiUser,
  },
];

export const UniswapLayout = ({ children }: { children: React.ReactNode }) => {
  const calculator = useSelectedLayoutSegment() === "tick-to-price";
  return (
    <Layout minW={calculator ? 0 : "max-content"}>
      {calculator && (
        <Box display={{ base: "block", lg: "none" }}>
          <Menu>
            <MenuButton
              as={Button}
              size="sm"
              variant="ghost"
              rightIcon={<FiChevronDown />}
            >
              🦄 Uniswap
            </MenuButton>
            <MenuList>
              {SidebarItems.map((item) => (
                <MenuItem
                  key={item.path}
                  as="a"
                  href={getPath(subdomains.UNISWAP.base) + item.path}
                >
                  {item.name}
                </MenuItem>
              ))}
            </MenuList>
          </Menu>
        </Box>
      )}
      <HStack alignItems={"stretch"} h="full" spacing={0}>
        <Box display={calculator ? { base: "none", lg: "block" } : "block"}>
          <Sidebar
            heading="🦄 Uniswap"
            items={SidebarItems}
            subdomain={subdomains.UNISWAP.base}
          />
        </Box>
        <Box
          w="full"
          flex={1}
          minW={calculator ? 0 : "auto"}
          p={calculator ? { base: 0, lg: 6 } : 6}
        >
          {children}
        </Box>
      </HStack>
    </Layout>
  );
};
