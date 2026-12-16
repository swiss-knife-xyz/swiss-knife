"use client";

import { useState } from "react";
import {
  Box,
  Button,
  Switch,
  FormLabel,
  Icon,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Grid,
  Heading,
  HStack,
  IconButton,
  Input,
  Text,
  VStack,
} from "@chakra-ui/react";
import {
  FiRepeat,
  FiBarChart,
  FiDollarSign,
  FiLayers,
  FiTarget,
  FiHash,
  FiTrendingUp,
  FiTrendingDown,
} from "react-icons/fi";
import { useLocalStorage } from "usehooks-ts";
import { isAddress } from "viem";
import { AddressBookButton } from "@/components/AddressBook/AddressBookButton";
import { CopyToClipboard } from "@/components/CopyToClipboard";
import { convert, type Field } from "./conversion";

const presets = [
  [18, 18],
  [18, 6],
  [6, 18],
  [18, 8],
];
const storage = { initializeWithValue: false };

function useToken(id: "A" | "B") {
  const key = "tick-to-price-token" + id;
  const [name, setName] = useLocalStorage(key + "Name", "", storage);
  const [address, setAddress] = useLocalStorage(key + "Address", "", storage);
  const [decimals, setDecimals] = useLocalStorage<number | "">(
    key + "Decimals",
    18,
    storage
  );
  return {
    id,
    name: name ?? "",
    setName,
    address: address ?? "",
    setAddress,
    decimals: decimals ?? 18,
    setDecimals,
  };
}

export default function TickToPrice() {
  const a = useToken("A");
  const b = useToken("B");
  const [auto, setAuto] = useState(false);
  const [tick, setTick] = useLocalStorage(
    "tick-to-price-tickInput",
    "",
    storage
  );
  const [field, setField] = useState<Field>("tick");
  const [price, setPrice] = useState("");
  const input = field === "tick" ? (tick ?? "") : price;
  const validAddresses =
    isAddress(a.address) &&
    isAddress(b.address) &&
    a.address.toLowerCase() !== b.address.toLowerCase();
  const reversed =
    auto && validAddresses && BigInt(a.address) > BigInt(b.address);
  const [first, second] = reversed ? [b, a] : [a, b];
  const name0 = first.name.trim() || "token0";
  const name1 = second.name.trim() || "token1";

  let error = "";
  let result: ReturnType<typeof convert> | undefined;
  if (auto && !validAddresses) {
    error = "Enter two different contract addresses to sort the tokens.";
  } else if (
    first.decimals === "" ||
    second.decimals === "" ||
    [first, second].some((t) => Number(t.decimals) > 255)
  ) {
    error = "Decimals must be between 0 and 255.";
  } else if (input.trim()) {
    try {
      result = convert(field, input, first.decimals, second.decimals);
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      error = e.message;
    }
  }

  function swap() {
    a.setName(b.name);
    b.setName(a.name);
    a.setDecimals(b.decimals);
    b.setDecimals(a.decimals);
    a.setAddress(b.address);
    b.setAddress(a.address);
  }

  function conversionField(key: Field, label: string) {
    const output = result?.[key];
    const display =
      typeof output === "number"
        ? String(output)
        : output?.toSignificantDigits(14).toString();
    const full = output?.toString();
    const isTick = key === "tick";
    const accent = isTick
      ? "orange.400"
      : key === "forward"
        ? "green.400"
        : "blue.400";
    return (
      <Box minW={0} w="full" maxW={isTick ? "360px" : undefined} mx="auto">
        <HStack
          as="label"
          htmlFor={key}
          justify="center"
          mb={2}
          color="gray.300"
          fontSize={isTick ? "lg" : "md"}
          fontWeight="semibold"
        >
          <Icon
            as={
              isTick
                ? FiTarget
                : key === "forward"
                  ? FiTrendingUp
                  : FiTrendingDown
            }
            color={accent}
            boxSize={isTick ? 5 : 4}
          />
          <Text as="span" overflowWrap="anywhere">
            {label}
          </Text>
        </HStack>
        <InputGroup size="lg">
          {isTick && (
            <InputLeftElement pointerEvents="none">
              <Icon as={FiHash} color={accent} />
            </InputLeftElement>
          )}
          <Input
            id={key}
            minW={0}
            textAlign="center"
            fontSize={isTick ? "xl" : "lg"}
            sx={{ fontVariantNumeric: "tabular-nums" }}
            bg="whiteAlpha.50"
            borderColor="whiteAlpha.200"
            focusBorderColor={accent}
            color={key === field ? "gray.100" : accent}
            placeholder={isTick ? "Enter tick" : "Enter price"}
            value={key === field ? input : (display ?? "")}
            title={full}
            maxLength={320}
            pl={isTick ? 12 : { base: 2, md: 10 }}
            pr={10}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setField(key);
              if (isTick) setTick(e.target.value);
              else setPrice(e.target.value);
            }}
          />
          {full && (
            <InputRightElement>
              <CopyToClipboard
                px={1}
                aria-label={`Copy ${label}`}
                title="Copy full value"
                textToCopy={full}
              />
            </InputRightElement>
          )}
        </InputGroup>
      </Box>
    );
  }

  function tokenInputs(token: typeof a) {
    const index = token === first ? 0 : 1;
    const label = "Token " + (auto ? token.id : index);
    const accent = token === a ? "blue.400" : "green.400";
    return (
      <Box
        minW={0}
        bg="whiteAlpha.50"
        borderWidth="1px"
        rounded="lg"
        p={{ base: 3, md: 5 }}
      >
        <HStack mb={3}>
          <Icon as={FiDollarSign} color={accent} boxSize={5} />
          <Heading size="md" color="gray.300">
            {label}
          </Heading>
          {auto && validAddresses && (
            <Text ml="auto" fontSize="sm" color={accent}>
              token{index}
            </Text>
          )}
        </HStack>
        <Grid templateColumns="minmax(0,1fr) 76px" gap={3}>
          <Box>
            <FormLabel htmlFor={token.id}>Token Name</FormLabel>
            <Input
              id={token.id}
              aria-label={label + " name"}
              placeholder={
                auto && !validAddresses ? "token" + token.id : "token" + index
              }
              focusBorderColor={accent}
              value={token.name}
              onChange={(e) => token.setName(e.target.value)}
            />
          </Box>
          <Box>
            <FormLabel htmlFor={token.id + "decimals"}>Decimals</FormLabel>
            <Input
              id={token.id + "decimals"}
              aria-label={label + " decimals"}
              inputMode="numeric"
              textAlign="center"
              focusBorderColor={accent}
              value={token.decimals}
              onChange={(e) => {
                const value = e.target.value;
                if (/^\d{0,3}$/.test(value))
                  token.setDecimals(value === "" ? "" : Number(value));
              }}
            />
          </Box>
        </Grid>
        {auto && (
          <Box mt={3}>
            <HStack justify="space-between" mb={1}>
              <FormLabel mb={0} htmlFor={token.id + "address"}>
                Contract Address
              </FormLabel>
              <AddressBookButton onSelect={token.setAddress} />
            </HStack>
            <Input
              id={token.id + "address"}
              aria-label={label + " address"}
              placeholder="0x…"
              focusBorderColor={accent}
              value={token.address}
              onChange={(e) => token.setAddress(e.target.value.trim())}
            />
          </Box>
        )}
      </Box>
    );
  }

  return (
    <VStack
      maxW="850px"
      mx="auto"
      align="stretch"
      spacing={{ base: 4, md: 6 }}
      py={4}
    >
      <Box textAlign="center">
        <HStack justify="center" spacing={3} mb={3}>
          <Icon as={FiBarChart} color="blue.400" boxSize={{ base: 6, md: 8 }} />
          <Heading as="h1" size="xl" color="gray.100" letterSpacing="tight">
            Tick ↔ Price Converter
          </Heading>
        </HStack>
        <Text color="gray.400" fontSize={{ base: "md", md: "lg" }}>
          Convert between Uniswap v3 and v4 ticks and token prices.
        </Text>
      </Box>
      <Box
        bg="whiteAlpha.50"
        borderWidth="1px"
        rounded="lg"
        p={{ base: 4, md: 6 }}
      >
        {conversionField("tick", "Tick Value")}
        <Grid
          templateColumns={{ base: "1fr", md: "repeat(2,minmax(0,1fr))" }}
          gap={{ base: 4, md: 6 }}
          mt={5}
        >
          {conversionField("forward", name1 + " per " + name0)}
          {conversionField("inverse", name0 + " per " + name1)}
        </Grid>
        {error ? (
          <Text
            mt={3}
            textAlign="center"
            role="alert"
            color="orange.300"
            fontSize="sm"
          >
            {error}
          </Text>
        ) : (
          field !== "tick" &&
          result && (
            <Text mt={3} textAlign="center" color="gray.400" fontSize="sm">
              Tick rounds down to the nearest integer.
            </Text>
          )
        )}
      </Box>
      <Box borderWidth="1px" rounded="lg" p={{ base: 3, md: 4 }}>
        <HStack justify="space-between" flexWrap="wrap" gap={3} mb={4}>
          <HStack>
            <Icon as={FiLayers} color="purple.400" boxSize={5} />
            <Heading size="md" color="gray.300">
              Token Configuration
            </Heading>
          </HStack>
          <HStack fontSize="sm" color="gray.300">
            <Switch
              id="sort-addresses"
              size="sm"
              colorScheme="purple"
              isChecked={auto}
              onChange={(e) => setAuto(e.target.checked)}
            />
            <Text as="label" cursor="pointer" htmlFor="sort-addresses">
              Auto-sort by contract address
            </Text>
          </HStack>
        </HStack>
        <Grid
          position="relative"
          templateColumns={{ base: "1fr", md: "repeat(2,minmax(0,1fr))" }}
          gap={6}
          sx={{
            label: {
              color: "gray.400",
              fontSize: "sm",
              fontWeight: "medium",
              mr: 0,
            },
            input: { bg: "whiteAlpha.50", borderColor: "whiteAlpha.200" },
          }}
        >
          {tokenInputs(a)}
          {!auto && (
            <IconButton
              aria-label="Swap tokens"
              title="Swap tokens"
              icon={<FiRepeat />}
              position="absolute"
              zIndex={1}
              inset={0}
              boxSize="40px"
              m="auto"
              _hover={{ transform: "none" }}
              isRound
              borderWidth="1px"
              bg="gray.800"
              onClick={swap}
            />
          )}
          {tokenInputs(b)}
        </Grid>
        <HStack justify="center" mt={4} flexWrap="wrap">
          <Text fontSize="sm" color="gray.400" mr={1}>
            Decimal presets
          </Text>
          {presets.map(([x, y]) => {
            const active = a.decimals === x && b.decimals === y;
            return (
              <Button
                size="sm"
                key={x + "/" + y}
                aria-pressed={active}
                variant="outline"
                bg={active ? "purple.900" : undefined}
                borderColor={active ? "purple.400" : "whiteAlpha.300"}
                color={active ? "purple.200" : "gray.300"}
                colorScheme={active ? "purple" : "gray"}
                onClick={() => {
                  a.setDecimals(x);
                  b.setDecimals(y);
                }}
              >
                {x}/{y}
              </Button>
            );
          })}
        </HStack>
      </Box>
    </VStack>
  );
}
