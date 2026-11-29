"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { isAddress } from "viem";
import {
  Box,
  Button,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Select,
  VStack,
} from "@chakra-ui/react";
import { AddressInput } from "@/components/fnParams/inputs/AddressInput";
import { AddressBookButton } from "@/components/AddressBook/AddressBookButton";
import { storageLookupPlan } from "@/lib/storage/lookup";
import type { PathStep, StorageLayout } from "@/lib/storage/model";

export function StorageLookupForm({
  layout,
  typeId,
  depth,
  chainId,
  loading,
  onQuery,
}: {
  layout: StorageLayout;
  typeId: string;
  depth: number;
  chainId: number;
  loading: boolean;
  onQuery(steps: PathStep[], continues: boolean): void;
}) {
  const [values, setValues] = useState<string[]>([]);
  const [resolving, setResolving] = useState<Record<number, boolean>>({});
  const plan = storageLookupPlan(layout, typeId, 64 - depth);
  if (!plan.fields.length) return null;
  const update = (index: number, value: string) =>
    setValues((previous) => {
      const next = [...previous];
      next[index] = value;
      return next;
    });
  const disabled =
    loading ||
    Object.values(resolving).some(Boolean) ||
    plan.fields.some((field, index) => {
      const value = values[index] ?? "";
      if (
        field.type.label === "address" ||
        field.type.label.startsWith("contract ")
      )
        return !isAddress(value);
      return field.type.label !== "string" && !value.trim();
    });
  const submit = () => {
    if (disabled) return;
    onQuery(
      plan.fields.map((field, index) =>
        field.kind === "key"
          ? { kind: "key", key: values[index] ?? "" }
          : { kind: "index", index: values[index] ?? "" }
      ),
      plan.continues
    );
  };
  return (
    <Box
      as="form"
      mt={4}
      onSubmit={(e: React.FormEvent) => {
        e.preventDefault();
        submit();
      }}
    >
      <VStack align="stretch" spacing={4}>
        {plan.fields.map((field, index) => {
          const name =
            field.kind === "index"
              ? "Array index"
              : plan.fields.length === 1
                ? "Mapping key"
                : `Key ${index + 1}`;
          const label =
            field.kind === "index" ? name : `${name} (${field.type.label})`;
          const value = values[index] ?? "";
          const isAddress =
            field.type.label === "address" ||
            field.type.label.startsWith("contract ");
          return (
            <FormControl key={index}>
              {isAddress ? (
                <AddressInput
                  chainId={chainId}
                  input={{ name, type: field.type.label }}
                  value={value}
                  onChange={(e) => update(index, e.target.value)}
                  aria-label={label}
                  placeholder="0x.. or name"
                  isDisabled={loading}
                  setFunctionIsDisabled={(busy) =>
                    setResolving((previous) => ({ ...previous, [index]: busy }))
                  }
                  labelAction={
                    <AddressBookButton
                      onSelect={(address) => update(index, address)}
                      isDisabled={loading}
                    />
                  }
                  hideTags
                  hideQuickFillButtons
                />
              ) : (
                <>
                  <FormLabel fontSize="sm">{label}</FormLabel>
                  {field.type.label === "bool" ? (
                    <Select
                      value={value}
                      onChange={(e) => update(index, e.target.value)}
                      isDisabled={loading}
                    >
                      <option value="">Choose a key</option>
                      <option value="true">true</option>
                      <option value="false">false</option>
                    </Select>
                  ) : (
                    <Input
                      value={value}
                      onChange={(e) => update(index, e.target.value)}
                      autoComplete="off"
                      isDisabled={loading}
                    />
                  )}
                </>
              )}
            </FormControl>
          );
        })}
      </VStack>
      <HStack justify="center" mt={3}>
        <Button
          type="submit"
          size="sm"
          bg="primary.500"
          color="white"
          _hover={{ bg: "primary.600" }}
          isLoading={loading}
          isDisabled={disabled}
          rightIcon={
            plan.continues ? (
              <ArrowRight size={14} aria-hidden="true" />
            ) : undefined
          }
        >
          {plan.continues ? "Continue" : "Query"}
        </Button>
      </HStack>
    </Box>
  );
}
