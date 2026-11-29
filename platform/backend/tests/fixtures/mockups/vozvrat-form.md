# Metadata Details: CORE_DEV

# Form Structure: Document.ВозвратЗалога.Form.ФормаДокумента

## Items

- ФормаКоманднаяПанель (type: AutoCommandBar, id: -1, visible: false)
  - ФормаПровестиИЗакрыть (type: Button, id: 91, standardCommand: PostAndClose)
  - ФормаЗаписать (type: Button, id: 89, standardCommand: Write)
  - ФормаПровести (type: Button, id: 87, standardCommand: Post)
  - ПодменюСоздатьНаОсновании (type: FormGroup, id: 85, title: Створити на підставі, group: PopupGroupExtInfo)
  - ФормаГлобальныеКоманды (type: FormGroup, id: 83, title: Форма глобальні команди, group: ButtonGroupExtInfo)
  - ПодменюОтчеты (type: FormGroup, id: 75, title: Звіти, group: PopupGroupExtInfo)
    - ПодменюОтчетыВажное (type: FormGroup, id: 77, group: ButtonGroupExtInfo)
    - ПодменюОтчетыПерейти (type: FormGroup, id: 79, group: ButtonGroupExtInfo)
    - ПодменюОтчетыСмТакже (type: FormGroup, id: 81, group: ButtonGroupExtInfo)
  - ПодменюПечать (type: FormGroup, id: 200, title: Друк, group: PopupGroupExtInfo)
- Шапка (type: FormGroup, id: 41, title: Шапка, group: UsualGroupExtInfo Auto)
  - Лево (type: FormGroup, id: 42, title: Ліво, group: UsualGroupExtInfo Vertical Auto)
    - ГруппаДатаНомер (type: FormGroup, id: 28, title: Дата, номер, group: UsualGroupExtInfo Auto)
      - Номер (type: FormField, id: 29, dataPath: Объект.Number, field: type=InputField editMode=EnterOnInput)
      - Дата (type: FormField, id: 31, title: від, dataPath: Объект.Date, field: type=InputField editMode=EnterOnInput)
    - Организация (type: FormField, id: 141, dataPath: Объект.Организация, field: type=InputField editMode=Enter)
    - ЗаказСнаряжения (type: FormField, id: 93, dataPath: Объект.ЗаказСнаряжения, field: type=InputField editMode=Enter)
    - Контрагент (type: FormField, id: 96, dataPath: Объект.Контрагент, field: type=InputField editMode=Enter)
    - ВидЗалогаПроката (type: FormField, id: 99, dataPath: Объект.ВидЗалогаПроката, field: type=InputField editMode=Enter)
    - ДокументЗалога (type: FormField, id: 147, dataPath: Объект.ДокументЗалога, field: type=InputField editMode=Enter)
- ГруппаСтраницы (type: FormGroup, id: 23, title: Група сторінки, group: PagesGroupExtInfo)
  - СтраницаКомментарий (type: FormGroup, id: 24, title: Коментар, group: PageGroupExtInfo Vertical)
    - Комментарий (type: FormField, id: 25, dataPath: Объект.Комментарий, field: type=InputField editMode=Enter)
  - ЗалогБанковский (type: FormGroup, id: 102, title: Застава банківська, group: PageGroupExtInfo Vertical)
    - ЗалогБанковскийВалюта (type: FormField, id: 122, dataPath: Объект.ЗалогБанковскийВалюта, field: type=InputField editMode=Enter)
    - ЗалогБанковскийЭквайринговыйТерминал (type: FormField, id: 104, dataPath: Объект.ЗалогБанковскийЭквайринговыйТерминал, field: type=InputField editMode=Enter)
    - ЗалогБанковскийНомерПлатежнойКарты (type: FormField, id: 107, dataPath: Объект.ЗалогБанковскийНомерПлатежнойКарты, field: type=InputField editMode=Enter)
    - ЗалогБанковскийСумма (type: FormField, id: 110, dataPath: Объект.ЗалогБанковскийСумма, field: type=InputField editMode=Enter)
    - ЗалогБанковскийНомерЧекаЭТ (type: FormField, id: 113, dataPath: Объект.ЗалогБанковскийНомерЧекаЭТ, field: type=InputField editMode=Enter)
    - ЗалогБанковскийНомерКодАвторизации (type: FormField, id: 116, dataPath: Объект.ЗалогБанковскийНомерКодАвторизации, field: type=InputField editMode=Enter)
    - ЗалогБанковскийИдентификаторОперации (type: FormField, id: 144, dataPath: Объект.ЗалогБанковскийИдентификаторОперации, field: type=InputField editMode=Enter)
    - ЗалогБанковскийНомерСсылкиОперации (type: FormField, id: 119, dataPath: Объект.ЗалогБанковскийНомерСсылкиОперации, field: type=InputField editMode=Enter)
    - ЗалогБанковскийДатаТранзакции (type: FormField, id: 153, dataPath: Объект.ЗалогБанковскийДатаТранзакции, field: type=InputField editMode=Enter)
    - ЗалогБанковскийТипКарты (type: FormField, id: 156, dataPath: Объект.ЗалогБанковскийТипКарты, field: type=InputField editMode=Enter)
    - ЗалогБанковскийЭквайер (type: FormField, id: 159, dataPath: Объект.ЗалогБанковскийЭквайер, field: type=InputField editMode=Enter)
    - ЗалогБанковскийКлише (type: FormField, id: 162, dataPath: Объект.ЗалогБанковскийКлише, field: type=InputField editMode=Enter)
  - ЗалогБанковскийВозврат (type: FormGroup, id: 165, title: Залог банківський повернення, group: PageGroupExtInfo Vertical)
    - ЗалогБанковскийВозвратЭквайринговыйТерминал (type: FormField, id: 167, dataPath: Объект.ЗалогБанковскийВозвратЭквайринговыйТерминал, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратЭквайринговыйТерминалИД (type: FormField, id: 205, dataPath: Объект.ЗалогБанковскийВозвратЭквайринговыйТерминалИД, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратЭквайринговыйТерминалВерсия (type: FormField, id: 208, dataPath: Объект.ЗалогБанковскийВозвратЭквайринговыйТерминалВерсия, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратНомерПлатежнойКарты (type: FormField, id: 170, dataPath: Объект.ЗалогБанковскийВозвратНомерПлатежнойКарты, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратСумма (type: FormField, id: 173, dataPath: Объект.ЗалогБанковскийВозвратСумма, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратНомерЧекаЭТ (type: FormField, id: 176, dataPath: Объект.ЗалогБанковскийВозвратНомерЧекаЭТ, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратНомерКодАвторизации (type: FormField, id: 179, dataPath: Объект.ЗалогБанковскийВозвратНомерКодАвторизации, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратИдентификаторОперации (type: FormField, id: 202, dataPath: Объект.ЗалогБанковскийВозвратИдентификаторОперации, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратНомерСсылкиОперации (type: FormField, id: 185, dataPath: Объект.ЗалогБанковскийВозвратНомерСсылкиОперации, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратДатаТранзакции (type: FormField, id: 188, dataPath: Объект.ЗалогБанковскийВозвратДатаТранзакции, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратТипКарты (type: FormField, id: 191, dataPath: Объект.ЗалогБанковскийВозвратТипКарты, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратЭквайер (type: FormField, id: 194, dataPath: Объект.ЗалогБанковскийВозвратЭквайер, field: type=InputField editMode=Enter)
    - ЗалогБанковскийВозвратКлише (type: FormField, id: 197, dataPath: Объект.ЗалогБанковскийВозвратКлише, field: type=InputField editMode=Enter)
  - ЗалогНаличный (type: FormGroup, id: 125, title: Застава готівкова, group: PageGroupExtInfo Vertical)
    - ЗалогНаличнымиВалюта (type: FormField, id: 127, dataPath: Объект.ЗалогНаличнымиВалюта, field: type=InputField editMode=Enter)
    - ЗалогНаличнымиСумма (type: FormField, id: 130, dataPath: Объект.ЗалогНаличнымиСумма, field: type=InputField editMode=Enter)
    - ЗалогНаличнымиКасса (type: FormField, id: 133, dataPath: Объект.ЗалогНаличнымиКасса, field: type=InputField editMode=Enter)
  - ЗалогЦеннымиДокументами (type: FormGroup, id: 136, title: Застава цінними документами, group: PageGroupExtInfo Vertical)
    - ЯчейкаХранения (type: FormField, id: 138, dataPath: Объект.ЯчейкаХранения, field: type=InputField editMode=Enter)
- Менеджер (type: FormField, id: 5, dataPath: Объект.Менеджер, field: type=InputField editMode=EnterOnInput)
- Ответственный (type: FormField, id: 150, dataPath: Объект.Ответственный, field: type=InputField editMode=Enter)

## Attributes

| Name | Synonym | Type | Main | SavedData |
| --- | --- | --- | --- | --- |
| Объект |  | DocumentObject.ВозвратЗалога | true | true |
| ИспользоватьПодключаемоеОборудование | Використовувати обладнання для підключення | Boolean | false | false |
| ПоддерживаемыеТипыПодключаемогоОборудования | Підтримувані типи обладнання для підключення | String | false | false |

## Commands

| Name | Title | Action handler |
| --- | --- | --- |
| Заполнить | Заповнити | Заполнить |
| СчитатьПодарочныйСертификат | Ввести подарунковий сертифікат | СчитатьПодарочныйСертификат |

## Event handlers

| Element | Event | Handler |
| --- | --- | --- |
| (form) | NotificationProcessing | ОбработкаОповещения |
| (form) | OnOpen | ПриОткрытии |
| (form) | OnCreateAtServer | ПриСозданииНаСервере |
| (form) | OnClose | ПриЗакрытии |
| (form) | AfterWrite | ПослеЗаписи |
| (form) | AfterWriteAtServer | ПослеЗаписиНаСервере |
| (form) | OnReadAtServer | ПриЧтенииНаСервере |
| (form) | BeforeWrite | ПередЗаписью |
| (form) | BeforeWriteAtServer | ПередЗаписьюНаСервере |


---

