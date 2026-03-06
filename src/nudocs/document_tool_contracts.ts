import {z} from "zod";

export const DOCJSON_ID_PATTERNS = {
  paragraph: /^p-[A-Za-z0-9+/]{22}$/,
  table: /^t-[A-Za-z0-9+/]{22}$/,
  section: /^s-[A-Za-z0-9+/]{22}$/,
  image: /^i-[A-Za-z0-9+/]{22}$/,
  row: /^r-[A-Za-z0-9+/]{22}$/,
  cell: /^c-[A-Za-z0-9+/]{22}$/,
} as const;

const DocumentID = z.literal("d-0000000000000000000000");
const ParagraphID = z.string().regex(DOCJSON_ID_PATTERNS.paragraph);
const TableID = z.string().regex(DOCJSON_ID_PATTERNS.table);
const SectionID = z.string().regex(DOCJSON_ID_PATTERNS.section);
const ImageID = z.string().regex(DOCJSON_ID_PATTERNS.image);

const ColorSchema = z.string().regex(/^#([0-9a-fA-F]{3}){1,2}$/);
const AlignmentSchema = z.enum(["left", "center", "right", "justify", "start", "end"]);
const TabStopAlignmentSchema = z.enum(["left", "center", "right", "decimal"]);
const TabStopLeaderSchema = z.enum(["none", "dot", "heavy", "hyphen", "middleDot", "underscore"]);
const ListNumFormatSchema = z.enum([
  "none",
  "decimal",
  "decimalZero",
  "upperRoman",
  "lowerRoman",
  "upperLetter",
  "lowerLetter",
]);

const TextWrappingSchema = z.enum(["none", "square", "topAndBottom"]);
const PlacementHOriginSchema = z.enum([
  "margin",
  "page",
  "column",
  "character",
  "leftMargin",
  "rightMargin",
  "insideMargin",
  "outsideMargin",
]);
const PlacementVOriginSchema = z.enum([
  "margin",
  "page",
  "insideMargin",
  "outsideMargin",
  "paragraph",
  "line",
  "topMargin",
  "bottomMargin",
]);
const PlacementHAlignmentSchema = z.enum(["left", "right", "center", "inside", "outside"]);
const PlacementVAlignmentSchema = z.enum(["top", "bottom", "center", "inside", "outside"]);

const TabStopSchema = z.object({
  alignment: TabStopAlignmentSchema.optional(),
  position: z.number().optional(),
  leader: TabStopLeaderSchema.optional(),
});

const StyleTabStopSchema = z.object({
  alignment: TabStopAlignmentSchema,
  position: z.number(),
  leader: TabStopLeaderSchema,
});

const IndentationSchema = z.object({
  firstLineShift: z.number().optional(),
  left: z.number().optional(),
  right: z.number().optional(),
});

const StyleIndentationSchema = z.object({
  firstLineShift: z.number(),
  left: z.number(),
  right: z.number(),
});

const ListPropertiesSchema = z.object({
  level: z.number(),
  listFormatId: z.string(),
  listInstanceId: z.string(),
});

const MatrixSchema = z.array(z.number()).length(6);

const Vec2Schema = z.object({
  x: z.number(),
  y: z.number(),
});

const HyperlinkSchema = z.object({
  target: z.string(),
});

const VerticalTextAlignSchema = z.enum(["baseline", "super", "sub"]);

const RunPropertiesSchema = z.object({
  face: z.string().optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  pointSize: z.number().optional(),
  color: ColorSchema.optional(),
  highlight: z.union([ColorSchema, z.literal("none")]).optional(),
  underline: z.boolean().optional(),
  strikeout: z.boolean().optional(),
  hyperlink: HyperlinkSchema.optional(),
  verticalTextAlign: VerticalTextAlignSchema.optional(),
  commentIds: z.array(z.string()).optional(),
});

const ParagraphPropertiesSchema = z.object({
  styleId: z.string().optional(),
  rPr: RunPropertiesSchema.optional(),
  alignment: AlignmentSchema.optional(),
  indentation: IndentationSchema.optional(),
  tabStops: z.array(TabStopSchema).optional(),
  lineSpacingFactor: z.number().optional(),
  spaceBefore: z.number().optional(),
  spaceAfter: z.number().optional(),
  contextualSpacing: z.boolean().optional(),
  listProperties: ListPropertiesSchema.optional(),
  commentIds: z.array(z.string()).optional(),
});

const StyleSchema = z.object({
  alignment: AlignmentSchema,
  indentation: StyleIndentationSchema,
  listProperties: ListPropertiesSchema.optional(),
  tabStops: z.array(StyleTabStopSchema),
  lineSpacingFactor: z.number(),
  spaceBefore: z.number(),
  spaceAfter: z.number(),
  contextualSpacing: z.boolean(),
  face: z.string(),
  bold: z.boolean(),
  italic: z.boolean(),
  pointSize: z.number(),
  color: ColorSchema,
  highlight: z.union([ColorSchema, z.literal("none")]),
  underline: z.boolean(),
  strikeout: z.boolean(),
});

const ListLevelFormatSchema = z.object({
  rPr: RunPropertiesSchema.optional(),
  start: z.number().optional(),
  numberFormat: ListNumFormatSchema.optional(),
  text: z.string().optional(),
  textAlignment: AlignmentSchema.optional(),
  indentation: IndentationSchema.optional(),
});

const ListFormatSchema = z.object({
  levels: z.array(ListLevelFormatSchema),
});

const revisionInfoFields = () => ({
  id: z.string(),
  author: z.string().optional(),
  date: z.string().optional(),
});

const InsertionChangeSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("ins"),
});

const DeletionChangeSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("del"),
});

const RunPropertiesChangeSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("rPrChange"),
  prevRPr: RunPropertiesSchema.optional(),
});

const ParagraphPropertiesChangeSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("pPrChange"),
  prevPPr: ParagraphPropertiesSchema.optional(),
});

const NumberingChangeSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("numChange"),
  prevNumPr: ListPropertiesSchema.optional(),
});

const TableCellInsertionSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("tcIns"),
});

const TableCellDeletionSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("tcDel"),
});

const TableCellMergeSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("tcMerge"),
  rowSpan: z.number().optional(),
  prevRowSpan: z.number().optional(),
});

const TableGridChangeSchema = z.object({
  ...revisionInfoFields(),
  type: z.literal("tblGridChange"),
  prevGrid: z.array(z.number()).optional(),
});

const InlineContentRevisionSchema = z.union([InsertionChangeSchema, DeletionChangeSchema]);
const RunRevisionSchema = z.union([InsertionChangeSchema, DeletionChangeSchema, RunPropertiesChangeSchema]);
const ParagraphRevisionSchema = z.union([
  InsertionChangeSchema,
  DeletionChangeSchema,
  ParagraphPropertiesChangeSchema,
  RunPropertiesChangeSchema,
  NumberingChangeSchema,
]);
const TableRevisionSchema = z.union([
  z.object({
    ...revisionInfoFields(),
    type: z.literal("tblPrChange"),
    prevTPr: z.lazy(() => TablePropertiesSchema).optional(),
  }),
  TableGridChangeSchema,
]);
const TableRowRevisionSchema = z.union([InsertionChangeSchema, DeletionChangeSchema]);
const TableCellRevisionSchema = z.union([
  TableCellInsertionSchema,
  TableCellDeletionSchema,
  z.object({
    ...revisionInfoFields(),
    type: z.literal("tcPrChange"),
    prevTcPr: z.lazy(() => TableCellPropertiesSchema).optional(),
  }),
  TableCellMergeSchema,
]);

const TableCellShadingSchema = z.object({
  fill: z.union([ColorSchema, z.literal("none")]).optional(),
});

const TableCellPaddingSchema = z.object({
  l: z.number().optional(),
  r: z.number().optional(),
});

const TableCellBorderColorsSchema = z.object({
  l: ColorSchema.nullable().optional(),
  r: ColorSchema.nullable().optional(),
  t: ColorSchema.nullable().optional(),
  b: ColorSchema.nullable().optional(),
});

const TableCellBorderSchema = z.object({
  colors: TableCellBorderColorsSchema.optional(),
});

const TableCellPropertiesSchema = z.object({
  padding: TableCellPaddingSchema.optional(),
  shading: TableCellShadingSchema.optional(),
  border: TableCellBorderSchema.optional(),
  colSpan: z.number().optional(),
  rowSpan: z.number().optional(),
  commentIds: z.array(z.string()).optional(),
});

const TableColumnSchema = z.object({
  width: z.number().optional(),
});

const TablePropertiesSchema = z.object({
  indentation: z.number().optional(),
  cols: z.array(TableColumnSchema).optional(),
  commentIds: z.array(z.string()).optional(),
});

const PageNumFieldSchema: z.ZodType = z.lazy(() =>
  z.object({
    type: z.literal("pageNum"),
    content: z.array(InlineSchema).optional(),
  }),
);

const PageCountFieldSchema: z.ZodType = z.lazy(() =>
  z.object({
    type: z.literal("pageCount"),
    content: z.array(InlineSchema).optional(),
  }),
);

const FieldSchema = z.union([PageNumFieldSchema, PageCountFieldSchema]);

const InlineFieldSchema = z.object({
  type: z.literal("field"),
  field: FieldSchema,
  rPr: RunPropertiesSchema.optional(),
});

const FootnoteSchema: z.ZodType = z.lazy(() =>
  z.object({
    type: z.literal("footnote"),
    rPr: RunPropertiesSchema.optional(),
    elements: z.array(BlockLevelSchema),
  }),
);

const FootnoteRefSchema = z.object({
  type: z.literal("footnote/ref"),
  rPr: RunPropertiesSchema.optional(),
});

const EndnoteSchema: z.ZodType = z.lazy(() =>
  z.object({
    type: z.literal("endnote"),
    rPr: RunPropertiesSchema.optional(),
    elements: z.array(BlockLevelSchema),
  }),
);

const EndnoteRefSchema = z.object({
  type: z.literal("endnote/ref"),
  rPr: RunPropertiesSchema.optional(),
});

const TextRunSchema = z.object({
  type: z.literal("r"),
  rPr: RunPropertiesSchema.optional(),
  text: z.string().regex(/^[^\r\n]*$/),
  revs: z.array(RunRevisionSchema).optional(),
});

const TabSchema = z.object({
  type: z.literal("tab"),
  rPr: RunPropertiesSchema.optional(),
  revs: z.array(InlineContentRevisionSchema).optional(),
});

const SeparatorSchema = z.object({
  type: z.literal("separator"),
  rPr: RunPropertiesSchema.optional(),
  revs: z.array(InlineContentRevisionSchema).optional(),
});

const LineBreakSchema = z.object({
  type: z.literal("break/line"),
  rPr: RunPropertiesSchema.optional(),
  revs: z.array(InlineContentRevisionSchema).optional(),
});

const PageBreakSchema = z.object({
  type: z.literal("break/page"),
  rPr: RunPropertiesSchema.optional(),
  revs: z.array(InlineContentRevisionSchema).optional(),
});

const TextWrappingDistanceSchema = z.object({
  l: z.number().optional(),
  t: z.number().optional(),
  b: z.number().optional(),
  r: z.number().optional(),
});

const PositionOriginSchema = z.object({
  x: PlacementHOriginSchema.optional(),
  y: PlacementVOriginSchema.optional(),
});

const PositionAlignmentSchema = z.object({
  x: PlacementHAlignmentSchema.optional(),
  y: PlacementVAlignmentSchema.optional(),
});

const PositionOffsetSchema = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
});

const PositionSchema = z.object({
  origin: PositionOriginSchema.optional(),
  alignment: PositionAlignmentSchema.optional(),
  offset: PositionOffsetSchema.optional(),
});

const PlacementInlineSchema = z.object({
  type: z.literal("i"),
});

const PlacementFloatingSchema = z.object({
  type: z.literal("f"),
  allowOverlap: z.boolean().optional(),
  behindText: z.boolean().optional(),
  textWrapping: TextWrappingSchema.optional(),
  textWrappingDistance: TextWrappingDistanceSchema.optional(),
  position: PositionSchema.optional(),
});

const PlacementSchema = z.union([PlacementInlineSchema, PlacementFloatingSchema]);

const ImageSchema = z.object({
  type: z.literal("i"),
  id: z.string().optional(),
  rPr: RunPropertiesSchema.optional(),
  extent: Vec2Schema,
  transform: MatrixSchema.optional(),
  placement: PlacementSchema.optional(),
  source: z.object({
    resource: z.string(),
    matrix: MatrixSchema.optional(),
  }),
  revs: z.array(InlineContentRevisionSchema).optional(),
});

const InlineSchema = z.union([
  TextRunSchema,
  TabSchema,
  SeparatorSchema,
  LineBreakSchema,
  PageBreakSchema,
  ImageSchema,
  InlineFieldSchema,
  FootnoteSchema,
  FootnoteRefSchema,
  EndnoteSchema,
  EndnoteRefSchema,
]);

const ParagraphSchema = z.object({
  type: z.literal("p"),
  id: z.string().optional(),
  pPr: ParagraphPropertiesSchema.optional(),
  elements: z.array(InlineSchema),
  revs: z.array(ParagraphRevisionSchema).optional(),
});

const SimpleParagraphSchema = z.object({
  type: z.literal("p"),
  id: z.string().optional(),
  pPr: ParagraphPropertiesSchema.optional(),
  elements: z.array(z.union([TextRunSchema, TabSchema, SeparatorSchema, LineBreakSchema, PageBreakSchema, ImageSchema])),
  revs: z.array(ParagraphRevisionSchema).optional(),
});

const TableCellSchema: z.ZodType = z.lazy(() =>
  z.object({
    type: z.literal("td"),
    id: z.string().optional(),
    elements: z.array(BlockLevelSchema),
    tcPr: TableCellPropertiesSchema.optional(),
    revs: z.array(TableCellRevisionSchema).optional(),
  }),
);

const TableRowSchema = z.object({
  type: z.literal("tr"),
  id: z.string().optional(),
  cells: z.array(TableCellSchema).min(1),
  revs: z.array(TableRowRevisionSchema).optional(),
});

const TableSchema = z.object({
  type: z.literal("t"),
  id: z.string().optional(),
  rows: z.array(TableRowSchema).min(1),
  tPr: TablePropertiesSchema.optional(),
  revs: z.array(TableRevisionSchema).optional(),
});

const SimpleTableCellSchema: z.ZodType = z.lazy(() =>
  z.object({
    type: z.literal("td"),
    id: z.string().optional(),
    elements: z.array(SimpleBlockLevelSchema),
    tcPr: TableCellPropertiesSchema.optional(),
    revs: z.array(TableCellRevisionSchema).optional(),
  }),
);

const SimpleTableRowSchema = z.object({
  type: z.literal("tr"),
  id: z.string().optional(),
  cells: z.array(SimpleTableCellSchema).min(1),
  revs: z.array(TableRowRevisionSchema).optional(),
});

const SimpleTableSchema = z.object({
  type: z.literal("t"),
  id: z.string().optional(),
  rows: z.array(SimpleTableRowSchema).min(1),
  tPr: TablePropertiesSchema.optional(),
  revs: z.array(TableRevisionSchema).optional(),
});

const BlockLevelSchema = z.union([ParagraphSchema, TableSchema]);
const SimpleBlockLevelSchema = z.union([SimpleParagraphSchema, SimpleTableSchema]);

const charBudgetSchema = z.number().int().min(1).max(100000);

const queryTypeValues = [
  "list_sections",
  "list_styles",
  "list_list_formats",
  "list_elements",
  "search_elements",
  "scroll_elements",
  "view_image",
  "view_style",
  "view_list_format",
] as const;

const operationTypeValues = [
  "edit_section",
  "edit_style_list",
  "edit_list_format_list",
  "edit_image",
  "add_paragraphs",
  "add_table",
  "add_diagram",
  "replace_paragraph",
  "replace_table",
  "replace_diagram",
  "move_paragraphs_and_tables",
  "delete_element",
  "format_section",
  "delete_section",
  "replace_section_content",
  "set_run_format",
] as const;

export const QueryTypeSchema = z.enum(queryTypeValues);
export const OperationTypeSchema = z.enum(operationTypeValues);

const RegexQuerySchema = z.object({
  pattern: z.string(),
  ignoreCase: z.boolean(),
  multiline: z.boolean(),
});

const ListElementsQuerySchema = z.object({
  parentID: z.union([DocumentID, SectionID]),
  offset: z.number().int().min(0),
  charBudget: charBudgetSchema.optional(),
});

const SearchElementsQuerySchema = z.object({
  elementType: z.array(z.enum(["paragraph", "table", "image"])),
  regex: RegexQuerySchema.nullable(),
});

const ScrollElementsQuerySchema = z.object({
  anchorID: z.union([ParagraphID, TableID]),
  direction: z.enum(["before", "after"]),
  charBudget: charBudgetSchema.optional(),
});

const ViewImageQuerySchema = z.object({
  id: ImageID,
});

const ViewStyleQuerySchema = z.object({
  styleId: z.string().min(1),
});

const ViewListFormatQuerySchema = z.object({
  listFormatId: z.string().min(1),
});

export const DocumentQueryRequestSchema = z.discriminatedUnion("queryType", [
  z.object({queryType: z.literal("list_sections"), query: z.object({})}),
  z.object({queryType: z.literal("list_styles"), query: z.object({})}),
  z.object({queryType: z.literal("list_list_formats"), query: z.object({})}),
  z.object({queryType: z.literal("list_elements"), query: ListElementsQuerySchema}),
  z.object({queryType: z.literal("search_elements"), query: SearchElementsQuerySchema}),
  z.object({queryType: z.literal("scroll_elements"), query: ScrollElementsQuerySchema}),
  z.object({queryType: z.literal("view_image"), query: ViewImageQuerySchema}),
  z.object({queryType: z.literal("view_style"), query: ViewStyleQuerySchema}),
  z.object({queryType: z.literal("view_list_format"), query: ViewListFormatQuerySchema}),
]);

const EditSectionOperationSchema = z.object({
  id: SectionID,
  pageSetup: z.object({
    size: Vec2Schema,
    margins: z.object({
      l: z.number(),
      r: z.number(),
      t: z.number(),
      b: z.number(),
    }),
  }),
});

const EditStyleListOperationSchema = z.object({
  operation: z.enum(["add", "replace", "delete"]),
  styleId: z.string().min(1),
  style: StyleSchema.optional(),
});

const EditListFormatListOperationSchema = z.object({
  operation: z.enum(["add", "replace", "delete"]),
  listFormatId: z.string().min(1),
  listFormat: ListFormatSchema.optional(),
});

const EditImageOperationSchema = z.object({
  id: ImageID,
  imageProperties: z.object({
    rPr: RunPropertiesSchema.optional(),
    extent: Vec2Schema,
    transform: MatrixSchema.optional(),
    placement: PlacementSchema.optional(),
  }),
});

const AddParagraphsOperationSchema = z.object({
  anchor: z.object({id: z.union([ParagraphID, TableID, DocumentID]), edge: z.enum(["begin", "end"])}),
  content: z.array(SimpleParagraphSchema).min(1),
});

const AddTableOperationSchema = z.object({
  anchor: z.object({id: z.union([ParagraphID, DocumentID]), edge: z.enum(["begin", "end"])}),
  content: SimpleTableSchema,
});

const AddDiagramOperationSchema = z.object({
  description: z.string().min(1),
  anchor: z.object({id: z.union([ParagraphID, TableID, DocumentID]), edge: z.enum(["begin", "end"])}),
  mermaidJSCode: z.string().min(1),
});

const ReplaceParagraphOperationSchema = z.object({
  id: ParagraphID,
  content: ParagraphSchema,
});

const ReplaceTableOperationSchema = z.object({
  id: TableID,
  content: TableSchema,
});

const ReplaceDiagramOperationSchema = z.object({
  newDescription: z.string().min(1),
  id: ImageID,
  newMermaidJSCode: z.string().min(1),
});

const MoveParagraphsAndTablesOperationSchema = z.object({
  movingIDs: z.array(z.union([ParagraphID, TableID])).min(1),
  toAnchor: z.object({id: ParagraphID, edge: z.enum(["begin", "end"])}),
});

const DeleteElementOperationSchema = z.object({
  id: z.union([ParagraphID, TableID, ImageID]),
});

const HeadingSelectorSchema = z.object({
  headingText: z.string().min(1),
  match: z.enum(["exact", "contains"]).default("exact"),
  occurrence: z.number().int().min(1).default(1),
});

const SectionTargetSchema = z.discriminatedUnion("targetType", [
  z.object({
    targetType: z.literal("section_id"),
    sectionId: SectionID,
  }),
  z.object({
    targetType: z.literal("heading"),
    heading: HeadingSelectorSchema,
  }),
]);

const ParagraphPropertiesPatchSchema = ParagraphPropertiesSchema.partial().refine(
  value => Object.keys(value).length > 0,
  "paragraphPropertiesPatch must include at least one paragraph property",
);

const FormatSectionOperationSchema = z.object({
  target: SectionTargetSchema,
  paragraphPropertiesPatch: ParagraphPropertiesPatchSchema,
});

const DeleteSectionOperationSchema = z.object({
  target: SectionTargetSchema,
});

const ReplaceSectionContentOperationSchema = z.object({
  target: SectionTargetSchema,
  content: z.array(SimpleBlockLevelSchema).min(1),
});

const RunFormatPatchSchema = RunPropertiesSchema.partial().refine(
  value => Object.keys(value).length > 0,
  "format must include at least one run property",
);

const RunSelectionSchema = z.union([
  z.object({
    selectionType: z.literal("all"),
  }),
  z
    .object({
      selectionType: z.literal("range"),
      start: z.number().int().min(0),
      end: z.number().int().min(1),
    })
    .refine(value => value.end > value.start, {
      message: "Range end must be greater than start",
      path: ["end"],
    }),
]);

const SetRunFormatOperationSchema = z.object({
  paragraphId: ParagraphID,
  selection: RunSelectionSchema,
  format: RunFormatPatchSchema,
});

const EditRequestConstraintsSchema = z.object({
  expectedVersion: z.number().int().min(1).optional(),
  expectedRevisionId: z.string().min(1).optional(),
});

export const DocumentEditRequestSchema = z.discriminatedUnion("operationType", [
  EditRequestConstraintsSchema.extend({operationType: z.literal("edit_section"), operation: EditSectionOperationSchema}),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("edit_style_list"),
    operation: EditStyleListOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("edit_list_format_list"),
    operation: EditListFormatListOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({operationType: z.literal("edit_image"), operation: EditImageOperationSchema}),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("add_paragraphs"),
    operation: AddParagraphsOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({operationType: z.literal("add_table"), operation: AddTableOperationSchema}),
  EditRequestConstraintsSchema.extend({operationType: z.literal("add_diagram"), operation: AddDiagramOperationSchema}),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("replace_paragraph"),
    operation: ReplaceParagraphOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("replace_table"),
    operation: ReplaceTableOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("replace_diagram"),
    operation: ReplaceDiagramOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("move_paragraphs_and_tables"),
    operation: MoveParagraphsAndTablesOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("delete_element"),
    operation: DeleteElementOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("format_section"),
    operation: FormatSectionOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("delete_section"),
    operation: DeleteSectionOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("replace_section_content"),
    operation: ReplaceSectionContentOperationSchema,
  }),
  EditRequestConstraintsSchema.extend({
    operationType: z.literal("set_run_format"),
    operation: SetRunFormatOperationSchema,
  }),
]);

export type QueryType = z.infer<typeof QueryTypeSchema>;
export type OperationType = z.infer<typeof OperationTypeSchema>;
export type DocumentQueryRequest = z.infer<typeof DocumentQueryRequestSchema>;
export type DocumentEditRequest = z.infer<typeof DocumentEditRequestSchema>;
